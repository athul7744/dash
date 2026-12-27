/// <reference types="vitest/globals" />

/** The connection, in a word, in every header. */

import { cleanup, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ status: {} as object }));
vi.mock("@powersync/react", () => ({ useStatus: () => h.status }));
vi.mock("@/hooks/use-search-index", () => ({ useSearchIndexProgress: () => ({ status: "ready", done: 0, total: 0 }) }));
vi.mock("@/lib/powersync/db", () => ({ reconnectCloud: vi.fn() }));

import { SyncIndicator } from "@/components/SyncIndicator";

afterEach(cleanup);

describe("the sync status", () => {
  it.each([
    ["Connected", { connected: true, lastSyncedAt: new Date() }],
    ["Connecting", { connected: false, connecting: true }],
    ["Offline", { connected: false }],
    // Retrying after a failure is still offline, not a new hope every few seconds.
    ["Offline", { connected: false, connecting: true, dataFlowStatus: { downloadError: new Error("no network") } }],
  ])("reads %s in a header", (word, status) => {
    h.status = status;
    render(<SyncIndicator compact />);
    expect(screen.getByRole("button", { name: `Sync: ${word}` }).textContent).toBe(word);
  });

  it("keeps its name where only the dot fits", () => {
    h.status = { connected: true };
    render(<SyncIndicator dotOnly />);
    expect(screen.getByRole("button", { name: "Sync: Connected" }).textContent).toBe("");
  });
});
