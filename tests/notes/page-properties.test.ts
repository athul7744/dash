/// <reference types="vitest/globals" />

/** A page's properties share one JSON column; no edit to one of them may lose another. */

const store = vi.hoisted(() => ({ row: null as { properties: string } | null, writes: 0 }));

vi.mock("@/lib/powersync/db", () => ({
  db: {
    writeTransaction: async (run: (tx: object) => Promise<unknown>) =>
      run({
        getOptional: async () => (store.row ? { ...store.row } : null),
        execute: async (_sql: string, [properties]: string[]) => {
          store.writes += 1;
          store.row = { properties };
        },
      }),
  },
}));

import { writePageBanner } from "@/lib/notes/banner";
import { toggleNotePageFavorite, updateNotePageCustomValue, updateNotePageProperties } from "@/lib/notes/notes";
import { cancelUpdate, flushAllUpdates, flushUpdate, hasPendingWrites } from "@/lib/shared/debounced-update";

const saved = () => JSON.parse(store.row!.properties);

beforeEach(() => {
  vi.useFakeTimers();
  store.writes = 0;
  store.row = { properties: JSON.stringify({ emoji: "sun", custom: { d1: "old" }, kept: true }) };
});
afterEach(async () => {
  await flushAllUpdates();
  vi.useRealTimers();
});

describe("page properties", () => {
  it("keeps every quick edit, in one write", async () => {
    updateNotePageProperties("p1", { summary: "Four days" });
    toggleNotePageFavorite("p1", false);
    updateNotePageProperties("p1", { emoji: "moon" });
    updateNotePageCustomValue("p1", "d1", 1);
    updateNotePageCustomValue("p1", "d2", "two");
    writePageBanner("p1", { attachmentId: "att", align: 70 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved()).toEqual({ summary: "Four days", favorite: true, emoji: "moon", kept: true, custom: { d1: 1, d2: "two" }, banner: "att", bannerAlign: 70 });
    expect(store.writes).toBe(1);
  });

  it("keeps an edit saved early, as on leaving, and the one after it", async () => {
    updateNotePageProperties("p1", { summary: "Four days" });
    const leaving = flushUpdate("p1", "pages");
    toggleNotePageFavorite("p1", false);
    await leaving;
    await flushUpdate("p1", "pages");
    expect(saved()).toMatchObject({ summary: "Four days", favorite: true, kept: true });
    expect(hasPendingWrites()).toBe(false);
  });

  it("keeps what another device changed while an edit waited", async () => {
    updateNotePageProperties("p1", { summary: "Four days" });
    store.row = { properties: JSON.stringify({ emoji: "star" }) };
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved()).toEqual({ emoji: "star", summary: "Four days" });
  });

  it("removes a key, and only that one", async () => {
    updateNotePageCustomValue("p1", "d2", 2);
    updateNotePageCustomValue("p1", "d1", undefined);
    updateNotePageProperties("p1", { emoji: undefined });
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved()).toEqual({ custom: { d2: 2 }, kept: true });
  });

  it("turns the star back off on a second press before the first is saved", async () => {
    toggleNotePageFavorite("p1", false);
    toggleNotePageFavorite("p1", false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved().favorite).toBe(false);
  });

  it("reads custom values that were stored as a string of their own", async () => {
    store.row = { properties: JSON.stringify({ custom: JSON.stringify({ d1: "old" }) }) };
    updateNotePageCustomValue("p1", "d2", 2);
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved().custom).toEqual({ d1: "old", d2: 2 });
  });

  it("writes nothing when nothing changed, or the edit was called off", async () => {
    updateNotePageProperties("p1", { emoji: "sun" });
    await vi.advanceTimersByTimeAsync(1000);
    updateNotePageProperties("p1", { emoji: "moon" });
    cancelUpdate("p1", "properties", "pages");
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.writes).toBe(0);
    expect(hasPendingWrites()).toBe(false);
  });
});
