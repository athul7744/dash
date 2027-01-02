import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  setTheme: vi.fn(),
  push: vi.fn(),
  signOut: vi.fn(async () => {}),
  subscribe: vi.fn(async () => {}),
  push_state: "unsubscribed",
  batch: [] as unknown[],
  rejected: [] as unknown[],
  activities: [] as { name: string }[],
  addStarters: vi.fn(async () => ({ activities: 5, moods: 5 })),
  set: { examples: 0, removable: 0 },
  addExamples: vi.fn(async () => true),
  removeSet: vi.fn(async () => {}),
  undo: vi.fn(async () => {}),
  hasUpdate: false,
  applyUpdate: vi.fn(async () => {}),
  reset: vi.fn(async () => {}),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push, refresh: vi.fn(), prefetch: vi.fn() }) }));
vi.mock("next-themes", () => ({ useTheme: () => ({ theme: "dark", setTheme: h.setTheme }) }));
vi.mock("@powersync/react", () => ({
  useStatus: () => ({ hasSynced: true }),
  useQuery: (sql: string) => ({
    isLoading: false,
    data: sql === "STARTER_SET" ? [h.set] : sql.includes("rejected_uploads") ? h.rejected : sql.includes("activity_types") ? h.activities : sql.includes("moods") ? [] : h.batch,
  }),
}));
vi.mock("@/lib/tracker/starters", async (original) => ({ ...(await original<object>()), addStarters: h.addStarters }));
vi.mock("@/lib/shared/starter-set", () => ({ STARTER_SET_SQL: "STARTER_SET", addExamples: h.addExamples, removeStarterSet: h.removeSet }));
vi.mock("@/lib/powersync/db", () => ({ db: {}, resetLocalDatabase: h.reset }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { getSession: async () => ({ data: { session: { user: { email: "me@example.com" } } } }), signOut: h.signOut } }),
}));
vi.mock("@/lib/shared/notifications", () => ({
  getPushSubscriptionState: async () => h.push_state,
  subscribeToPush: h.subscribe,
  unsubscribeFromPush: vi.fn(),
}));
vi.mock("@/lib/shared/app-update", () => ({ checkForUpdate: async () => h.hasUpdate, applyUpdate: h.applyUpdate }));
vi.mock("@/lib/notes/import/undo-import", () => ({
  LAST_IMPORT_BATCH_QUERY: "",
  toImportBatchSummary: (row?: unknown) => row ?? null,
  undoImportBatch: h.undo,
}));
vi.mock("@/hooks/use-cached-query", async (original) => ({ ...(await original<object>()), clearRememberedQueries: vi.fn() }));

import { SettingsDialog } from "@/components/SettingsDialog";
import { ToastProvider } from "@/components/toast/ToastProvider";
import { clearRememberedQueries } from "@/hooks/use-cached-query";
import { DRIFT_STORAGE_KEY } from "@/lib/shared/drift";

const onOpenChange = vi.fn();
const onImport = vi.fn();
/** Opens Settings, on one of its pages. */
const show = (page?: RegExp) => {
  const view = render(<ToastProvider><SettingsDialog open onOpenChange={onOpenChange} onImportLogseq={onImport} /></ToastProvider>);
  if (page) fireEvent.click(screen.getByRole("button", { name: page }));
  return view;
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  document.body.removeAttribute("data-drift");
  h.push_state = "unsubscribed";
  h.batch = [];
  h.rejected = [];
  h.hasUpdate = false;
  h.set = { examples: 0, removable: 0 };
  clearRememberedQueries();
});

describe("Settings", () => {
  it("opens on a short menu, and Back or Escape on a page returns to it", () => {
    const { rerender } = show(/^Appearance/);
    expect(screen.getByRole("heading", { name: "Appearance" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Data/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "All settings" }));
    expect(screen.getByRole("heading", { name: "Settings" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /^Data/ }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenLastCalledWith(false);

    fireEvent.click(screen.getByRole("button", { name: /^About/ }));
    const at = (open: boolean) => rerender(<ToastProvider><SettingsDialog open={open} onOpenChange={onOpenChange} /></ToastProvider>);
    at(false);
    at(true);
    expect(screen.getByRole("heading", { name: "Settings" })).toBeTruthy();
  });

  it("adds the examples, and removes the whole set only after asking", async () => {
    const { unmount } = show(/^Data/);
    expect(screen.queryByRole("button", { name: /Remove the starter set/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Add examples/ }));
    expect(await screen.findByText("Added examples to each app.")).toBeTruthy();
    unmount();

    h.set = { examples: 9, removable: 12 };
    show(/^Data/);
    expect(screen.getByRole("button", { name: /Add examples/ }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Remove the starter set/ }));
    expect(h.removeSet).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Remove it all" }));
    expect(await screen.findByText("Starter set removed.")).toBeTruthy();
    expect(h.removeSet).toHaveBeenCalledTimes(1);
  });

  it("stops the moving background and starts it again", () => {
    show(/^Appearance/);
    const toggle = screen.getByRole("switch", { name: "Moving background" });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    expect(document.body.dataset.drift).toBe("off");
    expect(localStorage.getItem(DRIFT_STORAGE_KEY)).toBe("off");
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle);
    expect(document.body.dataset.drift).toBeUndefined();
    expect(localStorage.getItem(DRIFT_STORAGE_KEY)).toBe("on");
  });

  it("sets the theme and the display font, marking the current ones", () => {
    show(/^Appearance/);
    expect(screen.getByRole("button", { name: "Dark" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(h.setTheme).toHaveBeenCalledWith("light");
    fireEvent.click(screen.getByRole("button", { name: "Lora" }));
    expect(document.body.dataset.displayFont).toBe("lora");
    expect(screen.getByRole("button", { name: "Lora" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Fraunces" }));
  });

  it("turns notifications on, or says why it can't", async () => {
    const { unmount } = show(/^Notifications/);
    const toggle = screen.getByRole("switch", { name: "Push notifications" });
    await waitFor(() => expect(toggle.hasAttribute("data-disabled")).toBe(false));
    fireEvent.click(toggle);
    await waitFor(() => expect(h.subscribe).toHaveBeenCalledTimes(1));
    unmount();
    h.push_state = "denied";
    show(/^Notifications/);
    expect(await screen.findByText(/Turn notifications on in your browser/)).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Push notifications" }).hasAttribute("data-disabled")).toBe(true);
  });

  it("closes itself before opening the importer or the trash", () => {
    show();
    expect(screen.getByRole("link", { name: "Trash" }).getAttribute("href")).toBe("/trash");
    fireEvent.click(screen.getByRole("button", { name: /^Data/ }));
    fireEvent.click(screen.getByRole("button", { name: "Import from Logseq" }));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(onImport).toHaveBeenCalledTimes(1);
  });

  it("checks for an update and says when there is none", async () => {
    show(/^About/);
    fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));
    expect(await screen.findByText("You're on the latest version.")).toBeTruthy();
    expect(h.applyUpdate).not.toHaveBeenCalled();
    h.hasUpdate = true;
    fireEvent.click(await screen.findByRole("button", { name: "Check for updates" }));
    await waitFor(() => expect(h.applyUpdate).toHaveBeenCalledTimes(1));
  });

  it("offers to undo an import only when there was one", async () => {
    const { unmount } = show(/^Data/);
    expect(screen.queryByRole("button", { name: /Undo last import/ })).toBeNull();
    unmount();
    h.batch = [{ batchId: "x", pageCount: 2, importedAt: null }];
    show(/^Data/);
    fireEvent.click(screen.getByRole("button", { name: /Undo last import/ }));
    await waitFor(() => expect(h.undo).toHaveBeenCalledWith("x"));
  });

  it("adds the starter set when asked, and lists refused changes only when there are some", async () => {
    const { unmount } = show(/^Data/);
    expect(h.addStarters).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Add activities and moods/ }));
    expect(await screen.findByText("Added 5 activities and 5 moods.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /accepted/ })).toBeNull();
    unmount();

    h.rejected = [{ id: "r", table_name: "tags", row_id: "t", kind: "put", data: '{"name":"Work"}', reason: "duplicate key", created_at: "" }];
    show();
    fireEvent.click(screen.getByRole("button", { name: /1 change wasn't accepted/ }));
    expect(await screen.findByText("Tag: Work")).toBeTruthy();
    expect(screen.getByText("duplicate key")).toBeTruthy();
  });

  it("asks before resetting this device", async () => {
    show(/^Data/);
    fireEvent.click(screen.getByRole("button", { name: /Reset local data/ }));
    const confirm = await screen.findByRole("button", { name: "Reset and download again" });
    expect(h.reset).not.toHaveBeenCalled();
    fireEvent.click(confirm);
    await waitFor(() => expect(h.reset).toHaveBeenCalledTimes(1));
  });

  it("shows who is signed in and signs out", async () => {
    show(/^Account/);
    expect(await screen.findByText("me@example.com")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(h.push).toHaveBeenCalledWith("/login"));
    expect(h.signOut).toHaveBeenCalledTimes(1);
  });
});
