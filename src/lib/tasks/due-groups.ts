import type { Task } from "@/lib/powersync/AppSchema";
import { buildTaskOrderBy } from "@/lib/tasks/tasks";

/** The sections of the due-date view, in the order they show. */
const DUE_GROUPS = [
  { id: "overdue", label: "Overdue" },
  { id: "today", label: "Today" },
  { id: "upcoming", label: "Upcoming" },
  { id: "none", label: "No date" },
] as const;

export type DueGroupId = (typeof DUE_GROUPS)[number]["id"];

/** How many tasks each section may load. */
export type DueGroupLimits = Record<DueGroupId, number>;

/** A task row as `buildDueGroupQuery` returns it. */
export type DueGroupRow = Task & { due_group: DueGroupId; group_total: number };

interface DueGroup<T> {
  id: DueGroupId;
  label: string;
  /** Every task in the section, loaded or not. */
  total: number;
  tasks: T[];
}

/** The same limit for every section. */
export function dueGroupLimits(limit: number): DueGroupLimits {
  return { overdue: limit, today: limit, upcoming: limit, none: limit };
}

/**
 * The due-date view's query: each section pages on its own.
 *
 * One `LIMIT` over the whole list would fill the sections one after another, so
 * a long Overdue would hide that anything is due today. Ranking inside each
 * section shows the top of all of them at once, and `group_total` gives each
 * heading its true count without a second query.
 *
 * `where` is the caller's filter and `whereArgs` its parameters.
 */
export function buildDueGroupQuery(
  where: string,
  whereArgs: readonly (string | number)[],
  limits: DueGroupLimits,
  now: Date,
): { sql: string; params: (string | number)[] } {
  // The local day `now` falls in, as the instants `due_date` is stored in.
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString();
  const order = buildTaskOrderBy("due");
  return {
    // `datetime()` puts both sides in one form: synced rows and local ones don't
    // spell the same instant alike.
    sql: `SELECT * FROM (
      SELECT *,
        ROW_NUMBER() OVER (PARTITION BY due_group ORDER BY ${order}) AS group_rank,
        COUNT(*) OVER (PARTITION BY due_group) AS group_total
      FROM (
        SELECT *, CASE
          WHEN due_date IS NULL OR due_date = '' THEN 'none'
          WHEN datetime(due_date) < datetime(?) THEN 'overdue'
          WHEN datetime(due_date) < datetime(?) THEN 'today'
          ELSE 'upcoming' END AS due_group
        FROM tasks WHERE ${where}
      )
    ) WHERE group_rank <= CASE due_group ${DUE_GROUPS.map(({ id }) => `WHEN '${id}' THEN ?`).join(" ")} END
    ORDER BY ${order}`,
    params: [start, end, ...whereArgs, ...DUE_GROUPS.map(({ id }) => limits[id])],
  };
}

/** Split the rows into their sections, leaving out the empty ones. */
export function groupTasksByDue<T extends Pick<DueGroupRow, "due_group" | "group_total">>(rows: readonly T[]): DueGroup<T>[] {
  return DUE_GROUPS.flatMap(({ id, label }) => {
    const tasks = rows.filter((row) => row.due_group === id);
    return tasks.length > 0 ? [{ id, label, total: tasks[0].group_total, tasks }] : [];
  });
}
