/// <reference types="vitest/globals" />

/** Passing over a round of an event, on real SQLite. */
import { openTestDatabase, type TestDatabase } from "../tags/sqlite.helpers";

const h = vi.hoisted(() => ({ db: null as unknown as Record<string, unknown> }));
vi.mock("@/lib/powersync/db", () => ({ get db() { return h.db; } }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "u1" }));

import { createEvent, logOccurrence, parseEventContent, updateEvent } from "@/lib/events/events";
import { generateTaskForEvent, materializeDueEvents, skipOccurrence } from "@/lib/events/materialize";
import type { EventSchedule } from "@/lib/events/schedule";

let sqlite: TestDatabase;
const tasks = () => sqlite.all<{ due_date: string; state: string }>("SELECT due_date, state FROM tasks ORDER BY due_date").map(({ due_date, state }) => `${new Date(due_date).getDate()} ${state}`);
const content = (id: string) => parseEventContent(sqlite.all<{ content: string }>("SELECT content FROM blocks WHERE id = ?", [id])[0].content);
const on = (day: number, month = 0) => vi.setSystemTime(new Date(2027, month, day, 9));
const rent: EventSchedule = { freq: "monthly", day: 5 };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  on(4);
  sqlite = openTestDatabase();
  h.db = { ...sqlite, onChangeWithCallback: () => {} };
});
afterEach(() => vi.useRealTimers());

it("bins the open task, logs nothing, and makes none until the next round", async () => {
  const id = await createEvent({ title: "Rent", schedule: rent });
  await materializeDueEvents();
  expect(tasks()).toEqual(["5 pending"]);
  await skipOccurrence(id);
  await materializeDueEvents();
  expect(tasks()).toEqual(["5 trashed"]);
  on(3, 1);
  await materializeDueEvents();
  expect(tasks()).toEqual(["5 trashed", "5 pending"]);
  expect(sqlite.all("SELECT id FROM blocks WHERE type = 'occurrence'")).toEqual([]);
});

it("gives it all back on undo, without the task made since", async () => {
  const id = await createEvent({ title: "Plants", schedule: { freq: "interval", days: 3 }, daysBefore: 4 });
  await logOccurrence(id, { at: new Date(2027, 0, 2) });
  await materializeDueEvents();
  const before = content(id);
  const undo = await skipOccurrence(id);
  await materializeDueEvents();
  expect(tasks()).toEqual(["5 trashed", "8 pending"]);
  await undo?.();
  expect(tasks()).toEqual(["5 pending"]);
  expect(content(id)).toEqual(before);
});

it("counts a late interval on from today", async () => {
  const id = await createEvent({ title: "Filter", schedule: { freq: "interval", days: 30 }, daysBefore: 0 });
  await logOccurrence(id, { at: new Date(2026, 10, 1) });
  await skipOccurrence(id);
  expect(content(id).skippedThrough).toBe("2027-01-04");
  await materializeDueEvents();
  expect(tasks()).toEqual([]);
});

it("skips a round before its task is made, and can skip twice", async () => {
  const id = await createEvent({ title: "Rent", schedule: rent, daysBefore: 0 });
  await skipOccurrence(id);
  await skipOccurrence(id);
  expect(content(id).skippedThrough).toBe("2027-02-05");
  for (const month of [0, 1]) { on(5, month); await materializeDueEvents(); }
  expect(tasks()).toEqual([]);
});

it("leaves a task made by hand alone", async () => {
  const id = await createEvent({ title: "Rent", schedule: rent, daysBefore: 0 });
  await generateTaskForEvent(id);
  await skipOccurrence(id);
  expect(tasks().map((task) => task.split(" ")[1])).toEqual(["pending"]);
  expect(content(id)).toMatchObject({ skippedThrough: "2027-01-05", lastMaterializedKey: expect.stringMatching(/^manual:/) });
});

it("has nothing to skip for a one-off or no schedule, and forgets a skip when the schedule changes", async () => {
  expect(await skipOccurrence(await createEvent({ title: "Mum" }))).toBeNull();
  expect(await skipOccurrence(await createEvent({ title: "Visa", schedule: { freq: "once", date: "2027-03-01" } }))).toBeNull();
  const id = await createEvent({ title: "Rent", schedule: rent });
  await skipOccurrence(id);
  await updateEvent(id, { schedule: { freq: "monthly", day: 20 } });
  expect(content(id).skippedThrough).toBeNull();
});
