/// <reference types="vitest/globals" />

/** A task's reminders ahead of its due date, on real SQLite. */
import { differenceInCalendarDays } from "date-fns";

import { openTestDatabase, type TestDatabase } from "../tags/sqlite.helpers";

const h = vi.hoisted(() => ({ db: null as unknown as Record<string, unknown> }));
vi.mock("@/lib/powersync/db", () => ({ get db() { return h.db; } }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "u1" }));

import { createEvent, updateEvent } from "@/lib/events/events";
import { materializeDueEvents, trackCompletionLog } from "@/lib/events/materialize";
import { purgeEntity, softDeleteEntity } from "@/lib/shared/trash";
import { createTask } from "@/lib/tasks/create-task";
import { describeRemind, parseRemind, remindTimes } from "@/lib/tasks/remind-plan";
import { setTaskReminders, taskRemindersId } from "@/lib/tasks/task-reminders";

const plan = { start: 5, every: 2, at: "18:30" };
let sqlite: TestDatabase;
const saved = () => sqlite.all<{ id: string; content: string }>("SELECT id, content FROM blocks WHERE type = 'reminder'").map(({ id, content }) => ({ id, ...JSON.parse(content) }));
const on = (day: number) => vi.setSystemTime(new Date(2027, 0, day, 9));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  on(4);
  sqlite = openTestDatabase();
  h.db = { ...sqlite, onChangeWithCallback: () => {} };
});
afterEach(() => vi.useRealTimers());

it("keeps one set for a task, changes it in place, and takes it away", async () => {
  const id = await createTask({ title: "Passport", dueDate: new Date(2027, 0, 15), remind: plan });
  expect(saved()).toEqual([{ id: taskRemindersId(id), subjectId: id, ...plan }]);
  await Promise.all([setTaskReminders(id, { ...plan, start: 7 }), setTaskReminders(id, { ...plan, start: 8 })]);
  expect(saved()).toEqual([{ id: taskRemindersId(id), subjectId: id, ...plan, start: 8 }]);
  await setTaskReminders(id, null);
  expect(saved()).toEqual([]);
});

it("keeps them in the trash, and deletes them with the task", async () => {
  const id = await createTask({ title: "Passport", remind: plan });
  await softDeleteEntity("task", id);
  expect(saved()).toHaveLength(1);
  await purgeEntity("task", id);
  expect(saved()).toEqual([]);
});

it("gives an event's task its reminders, and makes it in time for the first", async () => {
  await createEvent({ title: "Rent", schedule: { freq: "monthly", day: 10 }, daysBefore: 1, remind: plan });
  await materializeDueEvents();
  expect(sqlite.all("SELECT id FROM tasks")).toEqual([]);
  on(5);
  await materializeDueEvents();
  const [task] = sqlite.all<{ id: string }>("SELECT id FROM tasks");
  expect(saved()).toEqual([{ id: taskRemindersId(task.id), subjectId: task.id, ...plan }]);
});

it("takes back the next task on Undo, unless its reminders were changed", async () => {
  for (const changed of [false, true]) {
    sqlite = openTestDatabase();
    h.db = { ...sqlite, onChangeWithCallback: () => {} };
    on(4);
    const event = await createEvent({ title: "Plants", schedule: { freq: "weekly", weekday: 2 }, daysBefore: 7 });
    await updateEvent(event, { remind: plan });
    await materializeDueEvents();
    const [first] = sqlite.all<{ id: string }>("SELECT id FROM tasks");
    const undo = await trackCompletionLog(first.id);
    on(6);
    await sqlite.execute("UPDATE tasks SET state = 'completed', completed_at = ? WHERE id = ?", [new Date().toISOString(), first.id]);
    await materializeDueEvents();
    const next = sqlite.all<{ id: string }>("SELECT id FROM tasks WHERE state = 'pending'")[0];
    if (changed) await setTaskReminders(next.id, { ...plan, every: 1 });
    await undo();
    expect(sqlite.all("SELECT id FROM tasks WHERE id = ?", [next.id])).toHaveLength(changed ? 1 : 0);
  }
});

it.each([[1, 1, "1"], [3, 1, "3 2 1"], [3, 0, "3"], [3, 2, "3 1"], [3, 7, "3"], [7, 2, "7 5 3 1"], [7, 7, "7"], [30, 7, "30 23 16 9 2"]])("counts %i days ahead, every %i, as %s", (start, every, days) => {
  const due = new Date(2027, 0, 15);
  const times = remindTimes({ start, every, at: "09:30" }, due);
  expect(times.map((time) => differenceInCalendarDays(due, time)).join(" ")).toBe(days);
  for (const time of times) expect([time.getHours(), time.getMinutes()]).toEqual([9, 30]);
});

it("says what is still to come, and reads nothing odd", () => {
  const due = new Date(2027, 0, 15);
  const now = new Date(2027, 0, 10, 12);
  expect(describeRemind({ start: 3, every: 1, at: "09:00" }, due, now)).toBe("3 reminders: Tue 12 Jan, Wed 13 Jan, Thu 14 Jan.");
  expect(describeRemind({ start: 9, every: 1, at: "13:00" }, due, now)).toBe("5 reminders: today, Mon 11 Jan, Tue 12 Jan and 2 more.");
  expect(describeRemind({ start: 9, every: 0, at: "09:00" }, due, now)).toBe("None left before it’s due.");
  expect(parseRemind(plan)).toEqual(plan);
  for (const bad of [null, "x", {}, { ...plan, start: 0 }, { ...plan, start: 1.5 }, { ...plan, every: -1 }, { ...plan, at: "25:00" }, { ...plan, at: "9:00" }, { ...plan, start: 999 }]) expect(parseRemind(bad)).toBeNull();
});
