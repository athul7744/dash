/**
 * Everything that carries a tag, across the apps — the SQL behind the tag pages.
 *
 * `entity_tags` says what is tagged but not whether it can still be opened: a row
 * outlives its item's trip to the trash (that is what makes a restore lossless)
 * and nothing removes one whose item was deleted on another device before the
 * delete synced. So membership is always read through `LIVE_ITEM_SQL`, and a
 * count on the index matches the list it leads to.
 *
 * Builders and formatters only: no database, so the tests run the same SQL
 * against a plain SQLite.
 */

import { differenceInCalendarDays, format } from "date-fns";

import { OCCURRENCE_DAYS_SQL } from "@/lib/events/recall";
import { dueTime } from "@/lib/tasks/due-time";

/**
 * What a tag can sit on. Quotes are in the list because an import may have tagged
 * some; no screen offers it.
 */
export type TaggedKind = "note" | "task" | "bookmark" | "event" | "highlight" | "quote";

/** The order the groups, the pills and the bars share. */
export const TAGGED_KINDS: readonly TaggedKind[] = ["note", "task", "bookmark", "event", "highlight", "quote"];

/**
 * True for a membership row (`et`) whose item is there to open: it exists as the
 * kind the row claims, it is not in the trash, and neither is what it hangs from —
 * a subtask's task, a block's page.
 */
const LIVE_ITEM_SQL = `(
  (et.entity_kind = 'task' AND EXISTS (
    SELECT 1 FROM tasks lt LEFT JOIN tasks lp ON lp.id = lt.parent_id
    WHERE lt.id = et.entity_id AND COALESCE(lt.state, '') != 'trashed' AND COALESCE(lp.state, '') != 'trashed'))
  OR (et.entity_kind = 'note' AND EXISTS (
    SELECT 1 FROM pages ln
    WHERE ln.id = et.entity_id AND ln.deleted_at IS NULL AND json_extract(ln.properties, '$.kind') IS NULL))
  OR (et.entity_kind IN ('bookmark', 'event', 'highlight', 'quote') AND EXISTS (
    SELECT 1 FROM blocks lb LEFT JOIN pages lbp ON lbp.id = lb.page_id
    WHERE lb.id = et.entity_id AND lb.type = et.entity_kind AND lb.deleted_at IS NULL AND lbp.deleted_at IS NULL))
)`;

export interface SqlQuery {
  sql: string;
  params: (string | number)[];
}

/** How many live items each tag is on, one row per tag and kind. */
export const TAG_USAGE_SQL = `SELECT et.tag_id AS tag_id, et.entity_kind AS kind, COUNT(DISTINCT et.entity_id) AS n
  FROM entity_tags et WHERE ${LIVE_ITEM_SQL} GROUP BY et.tag_id, et.entity_kind`;

/**
 * The live items carrying *every* one of `tagIds`. The first tag drives the scan
 * through its index; the rest are looked up per item.
 */
function matchedItems(tagIds: readonly string[], kind?: TaggedKind): SqlQuery {
  const [first = "", ...rest] = tagIds;
  const also = rest.map(() => "AND EXISTS (SELECT 1 FROM entity_tags o WHERE o.entity_id = et.entity_id AND o.tag_id = ?)");
  return {
    sql: `SELECT DISTINCT et.entity_id AS id, et.entity_kind AS kind FROM entity_tags et
      WHERE et.tag_id = ? ${also.join(" ")} ${kind ? "AND et.entity_kind = ?" : ""} AND ${LIVE_ITEM_SQL}`,
    params: [first, ...rest, ...(kind ? [kind] : [])],
  };
}

/** How many items of each kind carry every one of `tagIds`. */
export function kindCountsQuery(tagIds: readonly string[]): SqlQuery {
  const matched = matchedItems(tagIds);
  return { sql: `SELECT m.kind AS kind, COUNT(*) AS n FROM (${matched.sql}) m GROUP BY m.kind`, params: matched.params };
}

/** The other tags on those items, commonest first: what the list can be narrowed to. */
export function coTagsQuery(tagIds: readonly string[]): SqlQuery {
  const matched = matchedItems(tagIds);
  return {
    sql: `SELECT o.tag_id AS tag_id, COUNT(DISTINCT m.id) AS n
      FROM (${matched.sql}) m
      JOIN entity_tags o ON o.entity_id = m.id
      JOIN tags t ON t.id = o.tag_id
      WHERE o.tag_id NOT IN (${tagIds.map(() => "?").join(",")})
      GROUP BY o.tag_id ORDER BY n DESC, t.name COLLATE NOCASE ASC`,
    params: [...matched.params, ...tagIds],
  };
}

/** Every tag on the item, in one column, so a row's dots need no second query. */
const TAG_IDS = "(SELECT group_concat(a.tag_id) FROM entity_tags a WHERE a.entity_id = m.id) AS tag_ids";

const blockRows = (order: string) =>
  `SELECT m.id AS id, b.content AS content, ${TAG_IDS} FROM (:matched) m JOIN blocks b ON b.id = m.id ORDER BY ${order}, b.id`;

/**
 * One list per kind, each in the order its own app would want it: tasks still to
 * do before finished ones, everything else newest first.
 */
const ROWS_SQL: Record<TaggedKind, string> = {
  task: `SELECT m.id AS id, t.title AS title, t.due_date AS due_date, t.state AS state, t.completed_at AS completed_at,
      (SELECT COUNT(*) FROM tasks s WHERE s.parent_id = t.id AND s.state != 'trashed') AS steps,
      (SELECT COUNT(*) FROM tasks s WHERE s.parent_id = t.id AND s.state = 'completed') AS steps_done,
      ${TAG_IDS}
    FROM (:matched) m JOIN tasks t ON t.id = m.id
    ORDER BY t.state = 'completed',
      CASE WHEN t.state = 'completed' THEN NULL ELSE COALESCE(NULLIF(t.due_date, ''), '9999') END,
      COALESCE(t.completed_at, t.created_at) DESC, t.id`,
  note: `SELECT m.id AS id, p.title AS title, p.properties AS properties, p.updated_at AS updated_at,
      (SELECT content FROM blocks WHERE page_id = p.id AND parent_block_id IS NULL ORDER BY sort_rank ASC LIMIT 1) AS preview_content,
      ${TAG_IDS}
    FROM (:matched) m JOIN pages p ON p.id = m.id
    ORDER BY p.updated_at DESC, p.id`,
  bookmark: blockRows("json_extract(b.content, '$.addedAt') DESC"),
  quote: blockRows("json_extract(b.content, '$.addedAt') DESC"),
  highlight: blockRows("json_extract(b.content, '$.at') DESC"),
  // An event that tracks something else keeps its log on that thing, so its
  // history is looked up by the subject rather than by the event.
  event: `SELECT m.id AS id, b.content AS content, log.n AS log_count, log.days AS log_days,
      (SELECT COALESCE(NULLIF(t.due_date, ''), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')) FROM tasks t WHERE t.id = json_extract(b.content, '$.lastTaskId') AND t.state = 'pending') AS open_task,
      log.first_at AS first_at, log.last_at AS last_at, ${TAG_IDS}
    FROM (:matched) m JOIN blocks b ON b.id = m.id
    LEFT JOIN (
      SELECT json_extract(c.content, '$.subjectId') AS subject, COUNT(*) AS n, ${OCCURRENCE_DAYS_SQL} AS days,
        MIN(json_extract(c.content, '$.at')) AS first_at, MAX(json_extract(c.content, '$.at')) AS last_at
      FROM blocks c
      WHERE c.type = 'occurrence' AND c.deleted_at IS NULL AND c.page_id IN (
        SELECT page_id FROM blocks WHERE id IN (SELECT entity_id FROM entity_tags WHERE entity_kind = 'event'))
      GROUP BY json_extract(c.content, '$.subjectId')
    ) log ON log.subject = COALESCE(NULLIF(json_extract(b.content, '$.subjectId'), ''), b.id)
    ORDER BY log.last_at DESC, b.id`,
};

/** The items of one kind carrying every one of `tagIds`. No `limit` means all of them. */
export function taggedRowsQuery(kind: TaggedKind, tagIds: readonly string[], limit?: number): SqlQuery {
  const matched = matchedItems(tagIds, kind);
  return {
    sql: `${ROWS_SQL[kind].replace(":matched", () => matched.sql)} LIMIT ?`,
    // SQLite reads a negative limit as none.
    params: [...matched.params, limit ?? -1],
  };
}

export interface TagUsage {
  total: number;
  byKind: Partial<Record<TaggedKind, number>>;
}

/** Fold `TAG_USAGE_SQL`'s rows into one entry per tag. A tag on nothing has none. */
export function foldTagUsage(rows: readonly { tag_id: string; kind: string; n: number }[]): Map<string, TagUsage> {
  const usage = new Map<string, TagUsage>();
  for (const row of rows) {
    const entry = usage.get(row.tag_id) ?? { total: 0, byKind: {} };
    entry.total += row.n;
    entry.byKind[row.kind as TaggedKind] = row.n;
    usage.set(row.tag_id, entry);
  }
  return usage;
}

/** "12 things", the way every count of tagged items reads. */
export const thingCount = (n: number) => (n === 1 ? "1 thing" : `${n} things`);

/* ── One line of detail per row ─────────────────────────────────────────── */

const longDay = (day: Date, now: Date) => format(day, day.getFullYear() === now.getFullYear() ? "d MMMM" : "d MMMM yyyy");

/** A stored date as a Date, or null when there is none to show. */
function readDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** How a tagged task stands: finished and when, or its steps and its due date. */
export function taskDetail(
  task: { state: string | null; due_date: string | null; completed_at: string | null; steps: number; steps_done: number },
  now: Date,
): { text: string; late: boolean } {
  if (task.state === "completed") {
    const at = readDate(task.completed_at);
    return { text: at ? `Done ${longDay(at, now)}` : "Done", late: false };
  }
  const parts: string[] = [];
  if (task.steps > 0) parts.push(`${task.steps_done} of ${task.steps}`);
  const due = readDate(task.due_date);
  const days = due ? differenceInCalendarDays(due, now) : null;
  if (due && days !== null) {
    parts.push(
      days < 0 ? "overdue" : days === 0 ? `due today${dueTime(due) ? ` at ${dueTime(due)}` : ""}` : days === 1 ? "due tomorrow" : days <= 14 ? `due in ${days} days` : `due ${longDay(due, now)}`,
    );
  }
  const text = parts.join(", ") || "to do";
  return { text: text.charAt(0).toUpperCase() + text.slice(1), late: days !== null && days < 0 };
}

/** The day a highlight sits on, read as a local day: `yyyy-MM-dd` parsed as an instant would be UTC. */
export function highlightDetail(dayKey: string, now: Date): string {
  const [year, month, day] = dayKey.split("-").map(Number);
  return year && month && day ? longDay(new Date(year, month - 1, day), now) : "No date";
}

/* ── The page's address ─────────────────────────────────────────────────── */

/** The tag a path is about, or null on the index. Read off the URL so one prerendered page can stand in for every tag. */
export function tagIdFromPath(pathname: string): string | null {
  const segment = pathname.split("/")[2];
  if (!segment) return null;
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment; // A broken escape is no tag's id, and the page says so.
  }
}

/** A tag page's address, with what it is narrowed to and the kind it shows. */
export function tagHref(tagId: string, view: { with?: readonly string[]; kind?: TaggedKind | null } = {}): string {
  const query = [
    view.with?.length ? `with=${view.with.map(encodeURIComponent).join(",")}` : "",
    view.kind ? `kind=${view.kind}` : "",
  ].filter(Boolean);
  return `/tags/${encodeURIComponent(tagId)}${query.length ? `?${query.join("&")}` : ""}`;
}

/** Read that view back, dropping anything a stale or hand-edited address can't mean. */
export function parseTagView(params: { get(name: string): string | null }, tagId: string): { with: string[]; kind: TaggedKind | null } {
  const ids = (params.get("with") ?? "").split(",").filter((id) => id && id !== tagId);
  const kind = params.get("kind");
  return { with: [...new Set(ids)], kind: TAGGED_KINDS.find((candidate) => candidate === kind) ?? null };
}
