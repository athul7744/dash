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
    data: sql.includes("rejected_uploads") ? h.rejected : sql.includes("activity_types") ? h.activities : sql.includes("moods") ? [] : h.batch,
  }),
}));
vi.mock("@/lib/tracker/starters", async (original) => ({ ...(await original<object>()), addStarters: h.addStarters }));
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
import { DRIFT_STORAGE_KEY } from "@/lib/shared/drift";

const onOpenChange = vi.fn();
const onImport = vi.fn();
const show = () =>
  render(<ToastProvider><SettingsDialog open onOpenChange={onOpenChange} onImportLogseq={onImport} /></ToastProvider>);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  document.body.removeAttribute("data-drift");
  h.push_state = "unsubscribed";
  h.batch = [];
  h.rejected = [];
  h.hasUpdate = false;
});

describe("Settings", () => {
  it("stops the moving background and starts it again", () => {
    show();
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
    show();
    expect(screen.getByRole("button", { name: "Dark" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(h.setTheme).toHaveBeenCalledWith("light");
    fireEvent.click(screen.getByRole("button", { name: "Lora" }));
    expect(document.body.dataset.displayFont).toBe("lora");
    expect(screen.getByRole("button", { name: "Lora" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Fraunces" }));
  });

  it("turns notifications on, or says why it can't", async () => {
    const { unmount } = show();
    const toggle = screen.getByRole("switch", { name: "Push notifications" });
    await waitFor(() => expect(toggle.hasAttribute("data-disabled")).toBe(false));
    fireEvent.click(toggle);
    await waitFor(() => expect(h.subscribe).toHaveBeenCalledTimes(1));
    unmount();
    h.push_state = "denied";
    show();
    expect(await screen.findByText(/Turn notifications on in your browser/)).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Push notifications" }).hasAttribute("data-disabled")).toBe(true);
  });

  it("closes itself before opening the importer or the trash", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Import from Logseq" }));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(onImport).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Trash" }).getAttribute("href")).toBe("/trash");
  });

  it("checks for an update and says when there is none", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));
    expect(await screen.findByText("You're on the latest version.")).toBeTruthy();
    expect(h.applyUpdate).not.toHaveBeenCalled();
    h.hasUpdate = true;
    fireEvent.click(await screen.findByRole("button", { name: "Check for updates" }));
    await waitFor(() => expect(h.applyUpdate).toHaveBeenCalledTimes(1));
  });

  it("offers to undo an import only when there was one", async () => {
    const { unmount } = show();
    expect(screen.queryByRole("button", { name: /Undo last import/ })).toBeNull();
    unmount();
    h.batch = [{ batchId: "x", pageCount: 2, importedAt: null }];
    show();
    fireEvent.click(screen.getByRole("button", { name: /Undo last import/ }));
    await waitFor(() => expect(h.undo).toHaveBeenCalledWith("x"));
  });

  it("adds the starter set when asked, and lists refused changes only when there are some", async () => {
    const { unmount } = show();
    expect(h.addStarters).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Add starter activities and moods/ }));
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
    show();
    fireEvent.click(screen.getByRole("button", { name: /Reset local data/ }));
    const confirm = await screen.findByRole("button", { name: "Reset and download again" });
    expect(h.reset).not.toHaveBeenCalled();
    fireEvent.click(confirm);
    await waitFor(() => expect(h.reset).toHaveBeenCalledTimes(1));
  });

  it("shows who is signed in and signs out", async () => {
    show();
    expect(await screen.findByText("me@example.com")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(h.push).toHaveBeenCalledWith("/login"));
    expect(h.signOut).toHaveBeenCalledTimes(1);
  });
});
