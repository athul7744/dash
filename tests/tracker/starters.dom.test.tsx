import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { openTestDatabase, type TestDatabase } from "../tags/sqlite.helpers";

const h = vi.hoisted(() => ({ db: null as unknown as Record<string, unknown>, hasSynced: true }));
vi.mock("@/lib/powersync/db", () => ({ db: new Proxy({}, { get: (_t, key: string) => h.db[key] }) }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "user-1" }));
vi.mock("@powersync/react", () => ({
  useStatus: () => ({ hasSynced: h.hasSynced }),
  useQuery: (sql: string) => ({ data: (h.db as unknown as TestDatabase).all(sql), isLoading: false }),
}));

import { StarterOffer } from "@/components/tracker/StarterOffer";
import { ToastProvider } from "@/components/toast/ToastProvider";
import { addStarters } from "@/lib/tracker/starters";

let db: TestDatabase;
const count = (table: string) => db.all(`SELECT id FROM ${table}`).length;
const show = () => render(<ToastProvider><StarterOffer /></ToastProvider>);

beforeEach(() => {
  db = openTestDatabase();
  h.db = db;
  h.hasSynced = true;
  window.localStorage.clear();
});

describe("addStarters", () => {
  it("skips a name or a mood value already in use, and adds nothing twice", async () => {
    db.insert("activity_types", { id: "a", name: " coding " });
    db.insert("moods", { id: "m", label: "Meh", value: 3 });
    expect(await addStarters()).toEqual({ activities: 4, moods: 4 });
    expect(await addStarters()).toEqual({ activities: 0, moods: 0 });
    expect(db.all("SELECT label FROM moods WHERE value = 3")).toEqual([{ label: "Meh" }]);
  });
});

describe("StarterOffer", () => {
  it("offers nothing before the first sync, when an account's own would look missing", () => {
    h.hasSynced = false;
    show();
    expect(screen.queryByRole("button", { name: "Add this set" })).toBeNull();
  });

  it("adds the set only when asked", async () => {
    show();
    expect(count("activity_types")).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Add this set" }));
    await waitFor(() => expect([count("activity_types"), count("moods")]).toEqual([5, 5]));
  });

  it("stays away once declined", () => {
    const { unmount } = show();
    fireEvent.click(screen.getByRole("button", { name: "No thanks" }));
    unmount();
    show();
    expect(screen.queryByRole("button", { name: "Add this set" })).toBeNull();
    expect(count("activity_types")).toBe(0);
  });
});
