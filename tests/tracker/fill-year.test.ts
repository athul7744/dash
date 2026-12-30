/// <reference types="vitest/globals" />

/** Filling a year with sleep, on a real SQLite: it writes thousands of rows, so which ones matters. */
import { openTestDatabase, type TestDatabase } from "../tags/sqlite.helpers";

const h = vi.hoisted(() => ({ db: null as unknown as Record<string, unknown>, flush: vi.fn(async () => {}) }));
vi.mock("@/lib/powersync/db", () => ({ db: new Proxy({}, { get: (_t, key: string) => h.db[key] }) }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "u1" }));
vi.mock("@/lib/shared/debounced-update", () => ({ flushAllUpdates: h.flush }));

import { emptyHours, fillYear, hoursFromTo, yearHours } from "@/lib/tracker/fill-year";

let db: TestDatabase;
const log = (id: string, activity: string, start: string) => db.insert("time_logs", { id, user_id: "u1", activity_name: activity, start_timestamp: start, duration_minutes: 60, created_at: "" });
const logs = () => db.all<{ id: string; activity_name: string; start_timestamp: string }>("SELECT * FROM time_logs ORDER BY start_timestamp");
const NIGHT = hoursFromTo(22, 6);

beforeEach(() => {
  h.flush.mockClear();
  db = openTestDatabase();
  h.db = db as unknown as Record<string, unknown>;
});

it("runs hours over midnight", () => {
  expect(NIGHT).toEqual([22, 23, 0, 1, 2, 3, 4, 5]);
  expect(hoursFromTo(1, 3)).toEqual([1, 2]);
  expect(hoursFromTo(7, 7)).toEqual([]);
});

it("covers 1 January to 31 December, leap days too", () => {
  const starts = yearHours(2026, NIGHT);
  expect(starts).toHaveLength(365 * 8);
  expect([starts[0], starts.at(-1)]).toEqual(["2026-01-01T00:00:00.000Z", "2026-12-31T23:00:00.000Z"]);
  expect(yearHours(2028, NIGHT)).toHaveLength(366 * 8);
});

it("fills only empty hours, however a saved one is spelt", async () => {
  log("mine", "Work", "2026-03-01T23:00:00+00:00");
  log("mine2", "Work", "2026-03-02 01:00:00Z");
  log("other-year", "Work", "2025-12-31T23:00:00.000Z");
  const { count } = await fillYear("Sleep", 2026, NIGHT);
  expect(count).toBe(365 * 8 - 2);
  expect(logs().filter((row) => row.activity_name === "Work").map((row) => row.id).sort()).toEqual(["mine", "mine2", "other-year"]);
  expect(new Set(logs().map((row) => Date.parse(row.start_timestamp))).size).toBe(365 * 8 + 1);
  expect(await emptyHours(2026, NIGHT)).toEqual([]);
  expect(db.all("SELECT DISTINCT user_id, duration_minutes FROM time_logs")).toEqual([{ user_id: "u1", duration_minutes: 60 }]);
});

it("leaves a tracked hour of 1 January alone, spelt with a space", async () => {
  log("first", "Work", "2026-01-01 00:00:00Z");
  log("next-year", "Work", "2027-01-01 00:00:00Z");
  expect(await emptyHours(2026, [0])).toHaveLength(364);
});

it("undoes only what it added, and leaves an hour repainted since", async () => {
  log("mine", "Sleep", "2026-05-05T23:00:00.000Z");
  const { undo, redo, count } = await fillYear("Sleep", 2026, NIGHT);
  await db.execute("UPDATE time_logs SET activity_name = 'Work' WHERE start_timestamp = '2026-05-06T00:00:00.000Z'");
  await undo();
  expect(logs().map((row) => [row.activity_name, row.start_timestamp])).toEqual([["Sleep", "2026-05-05T23:00:00.000Z"], ["Work", "2026-05-06T00:00:00.000Z"]]);
  await redo();
  expect(logs()).toHaveLength(count + 1);
  expect(logs().filter((row) => row.activity_name === "Work")).toHaveLength(1);
});

it("saves edits still waiting before it looks for empty hours", async () => {
  h.flush.mockImplementationOnce(async () => log("late", "Work", "2026-01-01T00:00:00.000Z"));
  expect(await emptyHours(2026, [0])).toHaveLength(364);
});

it("adds nothing when a write fails part of the way", async () => {
  await db.execute("CREATE TRIGGER stop BEFORE INSERT ON time_logs WHEN NEW.start_timestamp LIKE '2026-10%' BEGIN SELECT RAISE(ABORT, 'full'); END");
  await expect(fillYear("Sleep", 2026, NIGHT)).rejects.toThrow("full");
  expect(logs()).toEqual([]);
});
