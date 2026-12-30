/// <reference types="vitest/globals" />

/** Locking and opening a note on screen, over a real database and real encryption. */

import { useEffect, useReducer } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({ db: null as unknown as import("../../tags/sqlite.helpers").TestDatabase, toasts: [] as string[] }));

vi.mock("@/lib/powersync/db", () => ({ get db() { return h.db; } }));
vi.mock("@/lib/powersync/server-tables", async (original) => ({ ...(await original<object>()), requireServerTable: async () => {} }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: () => Promise.resolve("u") }));
vi.mock("@/lib/search/search-index", () => ({ forgetNoteText: async () => {} }));
vi.mock("@/components/toast/ToastProvider", () => ({ useToast: () => ({ toast: (toast: { message: string }) => h.toasts.push(toast.message) }) }));
// Reads again on every render; the tests render again after a change.
vi.mock("@powersync/react", async () => {
  const { useMemo } = await import("react");
  return {
    useQuery: (sql: string, params: unknown[] = []) => {
      const text = JSON.stringify(h.db.all(sql, params));
      return { data: useMemo(() => JSON.parse(text), [text]), isLoading: false };
    },
  };
});

import { LockDialog, type LockTask } from "@/components/notes/locked/LockDialog";
import { LockedNoteGate } from "@/components/notes/locked/LockedNoteGate";
import { useLockedNote } from "@/hooks/use-locked-note";
import { closeSession, sessionKeys } from "@/lib/encryption/session";

import { openTestDatabase } from "../../tags/sqlite.helpers";

const WORDS = "marmalade";
let refresh = () => {};
const seen: unknown[] = [];
let task: LockTask | null = null;

function Note({ id }: { id: string }) {
  const [, again] = useReducer((n: number) => n + 1, 0);
  useEffect(() => { refresh = again; }, []);
  const lock = useLockedNote(id);
  useEffect(() => { if (lock.opened) seen.push(lock.opened); });
  return (
    <>
      <LockDialog task={task} pageId={id} note={lock.opened?.note ?? null} onClose={() => { task = null; again(); }} onForgot={() => { task = "reset"; again(); }} onReset={() => { task = null; again(); }} />
      {lock.isLocked && !lock.opened ? <LockedNoteGate title="Plans" emoji={null} tags={[]} isOpening={lock.isOpening} problem={lock.problem} onForgot={() => { task = "reset"; again(); }} /> : null}
      {lock.opened ? <div data-testid="text">{lock.opened.blocks.map((block) => block.content).join()}</div> : null}
      {!lock.isLocked ? <div data-testid="plain">{lock.blockCount}</div> : null}
    </>
  );
}

const ask = (next: LockTask) => act(async () => { task = next; refresh(); });
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
const again = () => act(async () => refresh());

async function lockIt(password: string) {
  await ask("lock");
  await waitFor(() => screen.getByLabelText("New password"));
  type("New password", password);
  type("New password again", password);
  await press("Lock note");
  await waitFor(() => expect(h.toasts).toContain("Note locked"), { timeout: 5000 });
  await again();
}

beforeEach(async () => {
  h.db = openTestDatabase();
  await h.db.execute("CREATE TABLE IF NOT EXISTS ps_crud (id INTEGER PRIMARY KEY, data TEXT, tx_id INTEGER)");
  h.toasts = [];
  task = null;
  h.db.insert("pages", { id: "n1", title: "Plans", properties: '{"emoji":"star","summary":"marmalade too"}' });
  h.db.insert("blocks", { id: "b1", page_id: "n1", type: "text", sort_rank: "0|i00000:", content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: WORDS }] }] }) });
});
afterEach(async () => {
  cleanup();
  await closeSession("notes");
});

it("locks a note, refuses a wrong password, opens with the right one and shuts on leaving", async () => {
  const view = render(<Note id="n1" />);
  await lockIt("made-up-pass");
  expect(screen.getByText("This note is locked")).toBeTruthy();
  expect(JSON.stringify(h.db.all("SELECT * FROM blocks")) + JSON.stringify(h.db.all("SELECT * FROM pages")) + JSON.stringify(h.db.all("SELECT * FROM encrypted_items"))).not.toContain(WORDS);

  type("Password", "another-pass");
  await press("Unlock");
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("That password doesn't open it."));

  type("Password", "made-up-pass");
  await press("Unlock");
  await waitFor(() => expect(screen.getByTestId("text").textContent).toContain(WORDS));

  // The same object while nothing changes. A new one each time has the screens render each other for ever.
  seen.length = 0;
  await again();
  await again();
  expect(seen.length).toBeGreaterThan(1);
  expect(new Set(seen).size).toBe(1);

  view.unmount();
  await waitFor(() => expect(sessionKeys("notes")).toBeNull());
});

it("shows a note made read-only in Dash 1.5 as the plain note it is", () => {
  h.db.all("UPDATE pages SET properties = ?", ['{"locked":true}']);
  render(<Note id="n1" />);
  expect(screen.getByTestId("plain").textContent).toBe("1");
  expect(screen.queryByText("This note is locked")).toBeNull();
});

it("asks for a new password twice, and for enough of it", async () => {
  render(<Note id="n1" />);
  await ask("lock");
  await waitFor(() => screen.getByLabelText("New password"));
  expect(screen.getByText(/no one can open your locked notes/)).toBeTruthy();
  const state = () => [...screen.getAllByRole("listitem").slice(-2).map((rule) => rule.textContent), screen.getByRole<HTMLButtonElement>("button", { name: "Lock note" }).disabled];
  expect(state()).toEqual(["At least 8 characters, not yet", "Both are the same, not yet", true]);
  type("New password", "short");
  type("New password again", "short");
  expect(state()).toEqual(["At least 8 characters, not yet", "Both are the same, done", true]);
  type("New password", "long-enough");
  type("New password again", "long-enougH");
  expect(state()).toEqual(["At least 8 characters, done", "Both are the same, not yet", true]);
  await press("Lock note");
  expect(h.db.all("SELECT * FROM encryption_keys")).toHaveLength(0);
  // What it took before counts for nothing: only the last one opens the note.
  type("New password again", "long-enough");
  expect(state()).toEqual(["At least 8 characters, done", "Both are the same, done", false]);
  await press("Lock note");
  await waitFor(() => expect(h.toasts).toContain("Note locked"), { timeout: 5000 });
  await again();
  for (const wrong of ["short", "long-enougH"]) {
    type("Password", wrong);
    await press("Unlock");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("That password doesn't open it."));
  }
  type("Password", "long-enough");
  await press("Unlock");
  await waitFor(() => screen.getByTestId("text"));
});

it("shows what was typed when asked", async () => {
  render(<Note id="n1" />);
  await ask("lock");
  const field = await waitFor(() => screen.getByLabelText<HTMLInputElement>("New password"));
  type("New password", "made-up-pass");
  expect(field.type).toBe("password");
  fireEvent.click(screen.getAllByRole("button", { name: "Show password" })[0]);
  expect([field.type, field.value]).toEqual(["text", "made-up-pass"]);
  fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
  expect(field.type).toBe("password");
});

it("changes the password, then takes the lock off", async () => {
  render(<Note id="n1" />);
  await lockIt("made-up-pass");
  type("Password", "made-up-pass");
  await press("Unlock");
  await waitFor(() => screen.getByTestId("text"));

  await ask("password");
  type("Current password", "made-up-pass");
  type("New password", "second-pass");
  type("New password again", "second-pass");
  await press("Change password");
  await waitFor(() => expect(h.toasts).toContain("Password changed"), { timeout: 5000 });

  await act(() => closeSession("notes"));
  type("Password", "made-up-pass");
  await press("Unlock");
  await waitFor(() => screen.getByRole("alert"));
  type("Password", "second-pass");
  await press("Unlock");
  await waitFor(() => screen.getByTestId("text"));

  await ask("remove");
  await press("Remove lock");
  await waitFor(() => expect(h.toasts).toContain("Lock removed"));
  await again();
  expect(screen.getByTestId("plain").textContent).toBe("1");
  expect(h.db.all("SELECT * FROM encrypted_items")).toHaveLength(0);
  expect(h.db.all<{ properties: string }>("SELECT properties FROM pages")[0].properties).toContain("marmalade too");
});

it("doesn't say a lock was removed from a note that shut while it was asked", async () => {
  render(<Note id="n1" />);
  await lockIt("made-up-pass");
  type("Password", "made-up-pass");
  await press("Unlock");
  await waitFor(() => screen.getByTestId("text"));

  await ask("remove");
  await act(() => closeSession("notes"));
  await press("Remove lock");
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("locked itself again"));
  expect(h.toasts).not.toContain("Lock removed");
  expect(h.db.all("SELECT * FROM encrypted_items")).toHaveLength(1);
});

it("says so when the text hasn't arrived", async () => {
  render(<Note id="n1" />);
  await lockIt("made-up-pass");
  await h.db.execute("DELETE FROM encrypted_items");
  await again();
  type("Password", "made-up-pass");
  await press("Unlock");
  await waitFor(() => expect(screen.getByText(/isn't on this device yet/)).toBeTruthy());
  expect(screen.queryByLabelText("Password")).toBeNull();
});

it("resets a forgotten password by deleting the notes it locked, and no others", async () => {
  h.db.insert("pages", { id: "n2", title: "Open to all", properties: "{}" });
  render(<Note id="n1" />);
  await lockIt("made-up-pass");
  await press("Forgot password?");
  await waitFor(() => screen.getByRole("button", { name: "Delete 1 note and reset" }));
  expect(screen.getAllByRole("listitem").map((note) => note.textContent)).toEqual(["Plans"]);
  await press("Keep it");
  expect(h.db.all("SELECT id FROM pages")).toHaveLength(2);

  await press("Forgot password?");
  await waitFor(() => screen.getByRole("button", { name: "Delete 1 note and reset" }));
  await press("Delete 1 note and reset");
  await waitFor(() => expect(h.db.all("SELECT id FROM encryption_keys")).toHaveLength(0));
  expect(h.db.all("SELECT id FROM pages")).toEqual([{ id: "n2" }]);
  for (const table of ["encrypted_items", "encryption_keys", "blocks", "attachments"]) expect(h.db.all(`SELECT id FROM ${table}`)).toHaveLength(0);
});

it("keeps the notes that a password opened when another password is forgotten", async () => {
  render(<Note id="n1" />);
  await lockIt("made-up-pass");
  type("Password", "made-up-pass");
  await press("Unlock");
  await waitFor(() => screen.getByTestId("text"));
  h.db.insert("pages", { id: "n2", title: "From another device", properties: '{"encrypted":true}' });
  h.db.insert("encryption_keys", { id: "k2", purpose: "notes" });
  h.db.insert("encrypted_items", { id: "i2", item_type: "note", item_id: "n2", key_id: "k2" });
  await ask("reset");
  await waitFor(() => screen.getByRole("button", { name: "Delete 1 note and reset" }));
  expect(screen.getAllByRole("listitem").map((note) => note.textContent)).toEqual(["From another device"]);
  await press("Delete 1 note and reset");
  await waitFor(() => expect(h.db.all("SELECT id FROM pages")).toEqual([{ id: "n1" }]));
  expect(h.db.all("SELECT id FROM encryption_keys WHERE id = 'k2'")).toHaveLength(0);
  expect(h.db.all("SELECT id FROM encryption_keys")).toHaveLength(1);
  expect(h.db.all("SELECT id FROM encrypted_items")).toHaveLength(1);
});

it("asks for a new password after a reset, when the lock of the note on screen was just removed", async () => {
  render(<Note id="n1" />);
  await lockIt("made-up-pass");
  type("Password", "made-up-pass");
  await press("Unlock");
  await waitFor(() => screen.getByTestId("text"));
  h.db.insert("pages", { id: "n2", title: "Still locked", properties: '{"encrypted":true}' });
  h.db.insert("encrypted_items", { id: "i2", item_type: "note", item_id: "n2", key_id: (h.db.all("SELECT id FROM encryption_keys")[0] as { id: string }).id });
  await ask("remove");
  await press("Remove lock");
  await waitFor(() => screen.getByTestId("plain"), { timeout: 5000 });
  await waitFor(() => expect(sessionKeys("notes")).toBeNull());

  await ask("lock");
  await waitFor(() => screen.getByLabelText("Password of your locked notes"));
  await press("Forgot password?");
  await waitFor(() => screen.getByRole("button", { name: "Delete 1 note and reset" }));
  expect(screen.getAllByRole("listitem").map((note) => note.textContent)).toEqual(["Still locked"]);
  await press("Delete 1 note and reset");
  await waitFor(() => expect(h.db.all("SELECT id FROM encryption_keys")).toHaveLength(0));
  await ask("lock");
  await waitFor(() => screen.getByLabelText("New password"));

  // Lock it, take the lock off again: a password with no notes costs nothing to forget.
  type("New password", "second-pass");
  type("New password again", "second-pass");
  await press("Lock note");
  await waitFor(() => screen.getByText("This note is locked"), { timeout: 5000 });
  type("Password", "second-pass");
  await press("Unlock");
  await waitFor(() => screen.getByTestId("text"));
  await ask("remove");
  await press("Remove lock");
  await waitFor(() => expect(sessionKeys("notes")).toBeNull());
  await ask("lock");
  await waitFor(() => screen.getByLabelText("Password of your locked notes"));
  await press("Forgot password?");
  await waitFor(() => screen.getByText(/No note is locked with it/));
  await press("Reset password");
  await waitFor(() => expect(h.db.all("SELECT id FROM encryption_keys")).toHaveLength(0));
  expect(h.db.all("SELECT id FROM pages")).toEqual([{ id: "n1" }]);
}, 20_000);
