/// <reference types="vitest/globals" />

/** The due-date view's query, run on a real SQLite: its point is its SQL. */

import { buildDueGroupQuery, dueGroupLimits, groupTasksByDue, type DueGroupLimits, type DueGroupRow } from "@/lib/tasks/due-groups";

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

function load(limits: DueGroupLimits = dueGroupLimits(10), where = "parent_id IS NULL AND state IN (?)", args = ["pending"]) {
  const { sql, params } = buildDueGroupQuery(where, args, limits, NOW);
  return groupTasksByDue(t.all<DueGroupRow>(sql, params)).map((g) => ({ id: g.id, label: g.label, total: g.total, tasks: g.tasks.map((x) => x.id) }));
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
    expect(groupTasksByDue([])).toEqual([]);
  });

  it("pages each section on its own, and still counts all of it", () => {
    for (let i = 1; i <= 9; i++) add(`late-${i}`, at(i));
    for (let i = 1; i <= 4; i++) add(`today-${i}`, at(15, i));

    // A long Overdue doesn't use up the room of what is due today.
    expect(load(dueGroupLimits(3))).toEqual([
      { id: "overdue", label: "Overdue", total: 9, tasks: ["late-1", "late-2", "late-3"] },
      { id: "today", label: "Today", total: 4, tasks: ["today-1", "today-2", "today-3"] },
    ]);
    // Growing one leaves the other alone, and keeps what was there in place.
    expect(load({ ...dueGroupLimits(3), overdue: 5 }).map((g) => g.tasks)).toEqual([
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
    expect(load(dueGroupLimits(5), "parent_id IS NULL AND state IN (?) AND priority IN (?)", ["pending", "urgent"]).map((g) => [g.total, g.tasks])).toEqual([[1, ["urgent"]]]);
  });
});
