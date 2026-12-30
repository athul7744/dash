import type { Task } from "@/lib/powersync/AppSchema";
import { buildTaskOrderBy, PRIORITY_RANK, type TaskSort } from "@/lib/tasks/tasks";

/** The orders that put headings over the list; titles run in one piece. */
type GroupedSort = Exclude<TaskSort, "title">;

/** Each order's headings, in the order they show. */
const GROUPS = {
  due: [
    { id: "overdue", label: "Overdue" },
    { id: "today", label: "Today" },
    { id: "upcoming", label: "Upcoming" },
    { id: "none", label: "No date" },
  ],
  priority: [
    { id: "urgent", label: "Urgent" },
    { id: "high", label: "High" },
    { id: "medium", label: "Medium" },
    { id: "low", label: "Low" },
  ],
  created: [
    { id: "today", label: "Today" },
    { id: "week", label: "Last 7 days" },
    { id: "month", label: "Last 30 days" },
    { id: "older", label: "Older" },
  ],
} as const satisfies Record<GroupedSort, readonly { id: string; label: string }[]>;

export type TaskGroupId = (typeof GROUPS)[GroupedSort][number]["id"];

/** How many tasks a section loads at a time; several can be on screen at once. */
export const GROUP_PAGE_SIZE = 12;

/** A task row as `buildTaskGroupQuery` returns it. */
export type TaskGroupRow = Task & { task_group: TaskGroupId; group_total: number };

interface TaskGroup<T> {
  id: TaskGroupId;
  label: string;
  /** Every task in the section, loaded or not. */
  total: number;
  tasks: T[];
}

/**
 * The grouped list's query: each section pages on its own.
 *
 * One `LIMIT` over the whole list would fill the sections one after another, so
 * a long Overdue would hide that anything is due today. Ranking inside each
 * section shows the top of all of them at once, and `group_total` gives each
 * heading its true count without a second query.
 *
 * `where` is the caller's filter and `whereArgs` its parameters. A section
 * missing from `limits` loads one page.
 */
export function buildTaskGroupQuery({ sort, reversed = false, where, whereArgs, limits = {}, now }: {
  sort: GroupedSort;
  reversed?: boolean;
  where: string;
  whereArgs: readonly (string | number)[];
  limits?: Partial<Record<TaskGroupId, number>>;
  now: Date;
}): { sql: string; params: (string | number)[] } {
  // Midnight that many days from the local day `now` falls in, as the dates are stored.
  const midnight = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days).toISOString();
  // `datetime()` puts both sides in one form: synced rows and local ones don't
  // spell the same instant alike.
  const group = {
    due: {
      sql: `CASE
        WHEN due_date IS NULL OR due_date = '' THEN 'none'
        WHEN datetime(due_date) < datetime(?) THEN 'overdue'
        WHEN datetime(due_date) < datetime(?) THEN 'today'
        ELSE 'upcoming' END`,
      params: [midnight(0), midnight(1)],
    },
    priority: {
      sql: `CASE ${PRIORITY_RANK} ${GROUPS.priority.map(({ id }, rank) => `WHEN ${rank} THEN '${id}'`).join(" ")} END`,
      params: [],
    },
    created: {
      sql: `CASE
        WHEN datetime(created_at) >= datetime(?) THEN 'today'
        WHEN datetime(created_at) >= datetime(?) THEN 'week'
        WHEN datetime(created_at) >= datetime(?) THEN 'month'
        ELSE 'older' END`,
      params: [midnight(0), midnight(-6), midnight(-29)],
    },
  }[sort];
  const order = buildTaskOrderBy(sort, reversed);
  return {
    sql: `SELECT * FROM (
      SELECT *,
        ROW_NUMBER() OVER (PARTITION BY task_group ORDER BY ${order}) AS group_rank,
        COUNT(*) OVER (PARTITION BY task_group) AS group_total
      FROM (SELECT *, ${group.sql} AS task_group FROM tasks WHERE ${where})
    ) WHERE group_rank <= CASE task_group ${GROUPS[sort].map(({ id }) => `WHEN '${id}' THEN ?`).join(" ")} END
    ORDER BY ${order}`,
    params: [...group.params, ...whereArgs, ...GROUPS[sort].map(({ id }) => limits[id] ?? GROUP_PAGE_SIZE)],
  };
}

/** Split the rows into their sections, leaving out the empty ones. */
export function groupTasks<T extends Pick<TaskGroupRow, "task_group" | "group_total">>(rows: readonly T[], sort: GroupedSort, reversed = false): TaskGroup<T>[] {
  const groups: readonly { id: TaskGroupId; label: string }[] = GROUPS[sort];
  // What has no date stays last either way.
  const ordered = reversed
    ? [...groups.filter(({ id }) => id !== "none").reverse(), ...groups.filter(({ id }) => id === "none")]
    : groups;
  return ordered.flatMap(({ id, label }) => {
    const tasks = rows.filter((row) => row.task_group === id);
    return tasks.length > 0 ? [{ id, label, total: tasks[0].group_total, tasks }] : [];
  });
}
