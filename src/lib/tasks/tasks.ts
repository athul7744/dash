import { cancelUpdate, debouncedUpdate } from "@/lib/shared/debounced-update";
import { dueTime } from "@/lib/tasks/due-time";

/**
 * Move a task between done and not, recording *when* it was finished.
 *
 * Both halves belong together: `completed_at` is what the Day surface reads for
 * "finished on this day", and `updated_at` can't stand in for it — any later
 * edit moves that. Every surface that ticks a task goes through here so none of
 * them can write one without the other.
 *
 * The column is nullable, and tasks ticked before it existed carry nothing, so
 * anything ordering or displaying by it has to handle NULL rather than assume
 * every completed row has a timestamp.
 */
export function setTaskState(id: string, nextState: string) {
  debouncedUpdate(id, "state", nextState);
  debouncedUpdate(id, "completed_at", nextState === "completed" ? new Date().toISOString() : null);
}

/** Drop a pending state write for a task (it never changed after all). */
export function cancelTaskStateWrite(id: string) {
  cancelUpdate(id, "state");
  cancelUpdate(id, "completed_at");
}

/**
 * Priority color definitions for task indicators.
 */
export const PRIORITY_COLORS: Record<string, { bg: string; ring: string }> = {
  low: { bg: "bg-sky-500", ring: "ring-sky-500/30" },
  medium: { bg: "bg-amber-500", ring: "ring-amber-500/30" },
  high: { bg: "bg-orange-500", ring: "ring-orange-500/30" },
  urgent: { bg: "bg-red-600", ring: "ring-red-600/30" },
};

export const PRIORITY_LEVELS = Object.keys(PRIORITY_COLORS) as Array<keyof typeof PRIORITY_COLORS>;

export type TaskPriority = (typeof PRIORITY_LEVELS)[number];

/**
 * Read a stored priority, falling back to `medium` for null/blank — and for any
 * value the rows predate, which is why this validates instead of casting.
 */
export function asTaskPriority(value: string | null | undefined): TaskPriority {
  return PRIORITY_LEVELS.includes(value as TaskPriority) ? (value as TaskPriority) : "medium";
}

/**
 * Normalize a user-entered link: trim it and prepend `https://` when no scheme
 * is present. Returns "" for empty input.
 */
export function normalizeUrl(raw: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/**
 * Parse a link's hostname, normalizing scheme first. Returns null if invalid.
 */
export function getLinkHost(raw: string): string | null {
  const normalized = normalizeUrl(raw);
  if (!normalized) return null;
  try {
    return new URL(normalized).hostname || null;
  } catch {
    return null;
  }
}

/**
 * Find the first URL inside a block of free text — an `http(s)://…` or bare
 * `www.…` token — trims trailing punctuation, and returns it normalized (so
 * `www.` gets a scheme). Returns null when no valid URL is found.
 */
export function extractFirstUrl(text: string): string | null {
  const match = (text || "").match(/(?:https?:\/\/|www\.)[^\s]+/i);
  if (!match) return null;
  const candidate = match[0].replace(/[.,;:!?)\]}>"']+$/, "");
  return getLinkHost(candidate) ? normalizeUrl(candidate) : null;
}

/**
 * Orders the task list. Each one ends in `id ASC` on purpose: the list pages
 * with `LIMIT`, so a non-total order would let "load more" skip rows or show
 * one twice as the window grows.
 */
export type TaskSort = "due" | "priority" | "created" | "title";

export const TASK_SORT_OPTIONS: ReadonlyArray<{
  value: TaskSort;
  label: string;
  /** One word, for a phone's button. */
  short: string;
  /** What comes first, and what does when the order is turned around. */
  natural: string;
  reversed: string;
}> = [
  { value: "due", label: "Due date", short: "Due", natural: "Soonest first", reversed: "Latest first" },
  { value: "priority", label: "Priority", short: "Priority", natural: "Most urgent first", reversed: "Least urgent first" },
  { value: "created", label: "Date added", short: "Added", natural: "Newest first", reversed: "Oldest first" },
  { value: "title", label: "Title", short: "Title", natural: "A to Z", reversed: "Z to A" },
];

// Ranked from the same list the priority dots render from, so a new level can't
// exist in the UI without the order knowing about it. A row with none ranks as the
// medium it shows as (`asTaskPriority`).
export const PRIORITY_RANK = `CASE priority ${[...PRIORITY_LEVELS]
  .reverse()
  .map((level, rank) => `WHEN '${level}' THEN ${rank}`)
  .join(" ")} ELSE ${PRIORITY_LEVELS.length - 1 - PRIORITY_LEVELS.indexOf("medium")} END`;
const UNDATED_LAST = `CASE WHEN due_date IS NULL OR due_date = '' THEN 1 ELSE 0 END`;

/** Narrow an arbitrary `?sort=` value to a known sort, so a stale URL can't reach SQL. */
export function isTaskSort(value: string | null | undefined): value is TaskSort {
  return TASK_SORT_OPTIONS.some((option) => option.value === value);
}

/** `reversed` turns the order around, but what has no date still comes last. */
export function buildTaskOrderBy(sort: TaskSort, reversed = false): string {
  const [up, down] = reversed ? ["DESC", "ASC"] : ["ASC", "DESC"];
  switch (sort) {
    case "priority":
      return `${PRIORITY_RANK} ${up}, ${UNDATED_LAST}, due_date ASC, id ASC`;
    case "created":
      return `created_at ${down}, id ASC`;
    case "title":
      return `title COLLATE NOCASE ${up}, id ASC`;
    case "due":
    default:
      return `${UNDATED_LAST}, due_date ${up}, ${PRIORITY_RANK} ASC, id ASC`;
  }
}

/**
 * Compute due date display info from a Date object.
 */
export function getDueDateInfo(dueDate: Date | undefined): {
  show: boolean;
  bg: string;
  text: string;
  label: string;
  /** What to compare; the label is only wording. */
  when: "overdue" | "today" | "later" | null;
} {
  if (!dueDate) {
    return { show: false, bg: "", text: "", label: "", when: null };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(dueDate);
  due.setHours(0, 0, 0, 0);

  // Rounded, since a day the clocks change on is 23 or 25 hours long.
  const diffDays = Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return { show: true, bg: "bg-red-100 dark:bg-red-950", text: "text-red-700 dark:text-red-300", label: "Overdue", when: "overdue" };
  }
  if (diffDays === 0) {
    const time = dueTime(dueDate);
    return { show: true, bg: "bg-amber-100 dark:bg-amber-950", text: "text-amber-800 dark:text-amber-300", label: time ? `Today, ${time}` : "Due today", when: "today" };
  }
  return {
    show: true,
    bg: "bg-green-100 dark:bg-green-950",
    text: "text-green-800 dark:text-green-300",
    label: `In ${diffDays} ${diffDays === 1 ? "day" : "days"}`,
    when: "later",
  };
}
