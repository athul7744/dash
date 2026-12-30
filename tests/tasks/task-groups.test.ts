/// <reference types="vitest/globals" />

/** The grouped list's query, run on a real SQLite: its point is its SQL. */

import { buildTaskGroupQuery, groupTasks, type TaskGroupRow } from "@/lib/tasks/task-groups";

import { openTestDatabase, type TestDatabase } from "../tags/sqlite.helpers";

const NOW = new Date(2026, 5, 15, 14, 30);
const at = (day: number, hour = 0, minute = 0) => new Date(2026, 5, day, hour, minute).toISOString();

let t: TestDatabase;
beforeEach(() => {
  t = openTestDatabase();
});

function add(id: string, due_date: string | null, extra: Record<string, string | null> = {}) {
  t.insert("tasks", { id, title: id, state: "pending", priority: "medium", created_at: at(1), due_date, ...extra });
}

type Options = Partial<Parameters<typeof buildTaskGroupQuery>[0]>;
function load(options: Options = {}) {
  const { sort = "due", reversed } = options;
  const { sql, params } = buildTaskGroupQuery({ sort, where: "parent_id IS NULL AND state IN (?)", whereArgs: ["pending"], now: NOW, ...options });
  return groupTasks(t.all<TaskGroupRow>(sql, params), sort, reversed).map((g) => ({ id: g.id, label: g.label, total: g.total, tasks: g.tasks.map((x) => x.id) }));
}

describe("the due-date sections", () => {
  it("splits on the local day, with today running from midnight to midnight", () => {
    add("last-minute-yesterday", at(14, 23, 59));
    add("midnight", at(15));
    add("already-past-today", at(15, 9));
    add("last-minute-today", at(15, 23, 59));
    add("tomorrow", at(16));
    add("dateless", null);
    add("cleared-date", "");

    expect(load()).toEqual([
      { id: "overdue", label: "Overdue", total: 1, tasks: ["last-minute-yesterday"] },
      { id: "today", label: "Today", total: 3, tasks: ["midnight", "already-past-today", "last-minute-today"] },
      { id: "upcoming", label: "Upcoming", total: 1, tasks: ["tomorrow"] },
      { id: "none", label: "No date", total: 2, tasks: expect.arrayContaining(["dateless", "cleared-date"]) },
    ]);
  });

  it("reads a synced row's date like a local one", () => {
    // Postgres spells the zone out where `toISOString` writes Z.
    add("synced", at(15).replace(".000Z", "+00:00"));
    add("synced-tomorrow", at(16).replace(".000Z", "+00:00"));
    expect(load().map((g) => [g.id, g.tasks])).toEqual([["today", ["synced"]], ["upcoming", ["synced-tomorrow"]]]);
  });

  it("leaves out sections with nothing in them", () => {
    add("a", at(20));
    expect(load().map((g) => g.id)).toEqual(["upcoming"]);
    expect(groupTasks([], "due")).toEqual([]);
  });

  it("pages each section on its own, and still counts all of it", () => {
    for (let i = 1; i <= 9; i++) add(`late-${i}`, at(i));
    for (let i = 1; i <= 4; i++) add(`today-${i}`, at(15, i));

    // A long Overdue doesn't use up the room of what is due today.
    expect(load({ limits: { overdue: 3, today: 3 } })).toEqual([
      { id: "overdue", label: "Overdue", total: 9, tasks: ["late-1", "late-2", "late-3"] },
      { id: "today", label: "Today", total: 4, tasks: ["today-1", "today-2", "today-3"] },
    ]);
    // Growing one leaves the other alone, and keeps what was there in place.
    expect(load({ limits: { overdue: 5, today: 3 } }).map((g) => g.tasks)).toEqual([
      ["late-1", "late-2", "late-3", "late-4", "late-5"],
      ["today-1", "today-2", "today-3"],
    ]);
  });

  it("counts and shows only what the filter lets through", () => {
    add("mine", at(20));
    add("urgent", at(21), { priority: "urgent" });
    add("done", at(20), { state: "completed" });
    add("subtask", at(20), { parent_id: "mine" });

    expect(load().map((g) => [g.total, g.tasks])).toEqual([[2, ["mine", "urgent"]]]);
    expect(load({ where: "parent_id IS NULL AND state IN (?) AND priority IN (?)", whereArgs: ["pending", "urgent"] }).map((g) => [g.total, g.tasks])).toEqual([[1, ["urgent"]]]);
  });
});

describe("the other orders", () => {
  const ids = (options: Options) => load(options).map((g) => [g.id, g.tasks]);

  it("turns the due sections around, with no date still last", () => {
    add("late", at(3));
    add("later", at(9));
    add("now", at(15));
    add("soon", at(20));
    add("dateless", null);
    expect(ids({ reversed: true })).toEqual([["upcoming", ["soon"]], ["today", ["now"]], ["overdue", ["later", "late"]], ["none", ["dateless"]]]);
  });

  it("puts a task under the priority it shows, a missing one as medium", () => {
    add("u", at(20), { priority: "urgent" });
    add("m", at(18));
    add("blank", at(17), { priority: null });
    add("l", null, { priority: "low" });
    expect(ids({ sort: "priority" })).toEqual([["urgent", ["u"]], ["medium", ["blank", "m"]], ["low", ["l"]]]);
    expect(ids({ sort: "priority", reversed: true }).map(([id]) => id)).toEqual(["low", "medium", "urgent"]);
  });

  it("splits by the day a task was added", () => {
    add("today", null, { created_at: at(15) });
    add("yesterday", null, { created_at: at(14, 23, 59) });
    add("six-days-ago", null, { created_at: at(9) });
    add("seven-days-ago", null, { created_at: at(8, 23, 59) });
    add("last-year", null, { created_at: new Date(2025, 1, 1).toISOString() });
    const groups = [["today", ["today"]], ["week", ["yesterday", "six-days-ago"]], ["month", ["seven-days-ago"]], ["older", ["last-year"]]];
    expect(ids({ sort: "created" })).toEqual(groups);
    expect(ids({ sort: "created", reversed: true })).toEqual(groups.map(([id, tasks]) => [id, [...tasks].reverse()]).reverse());
  });
});
