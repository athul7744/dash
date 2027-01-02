import { v4 as uuidv4 } from "uuid";

import { deleteEntityEdges } from "@/lib/links/links";
import { setEntityTags, deleteEntityTags } from "@/lib/tags/entity-tags";
import { ensureSystemPage, nextSortRank } from "@/lib/notes/notes";
import { db } from "@/lib/powersync/db";
import { getCurrentUserId } from "@/lib/shared/auth";
import { SQL_UTC_NOW_EXPRESSION } from "@/lib/shared/debounced-update";
import { dueStatus, type DueStatus } from "@/lib/events/recall";
import { nextScheduledOccurrence, type EventSchedule } from "@/lib/events/schedule";
import { REF_KIND_LABEL, type RefKind } from "@/lib/links/tokens";
import { parseRemind, type RemindPlan } from "@/lib/tasks/remind-plan";

const REF_KIND_SET = new Set<string>(Object.keys(REF_KIND_LABEL));

/**
 * The Events app tracks recurring "things" — each a `type="event"` block on one
 * feature-owned system page (kind "event"), like Bookmarks/Quotes. A thing may
 * carry an optional **schedule** (drives task materialization, `materialize.ts`)
 * and an **occurrence log** — `type="occurrence"` child blocks recording when it
 * actually happened (drives last-done / cadence / heatmap / overdue). No schema
 * migration: everything is opaque JSON in existing `blocks`.
 */

export const EVENTS_KEY = "log";
export const EVENT_BLOCK_TYPE = "event";
export const OCCURRENCE_BLOCK_TYPE = "occurrence";
/** A task's reminders (`lib/tasks/task-reminders.ts`). It has its task as `subjectId`, so it goes when an occurrence of it would. */
export const REMINDER_BLOCK_TYPE = "reminder";

/**
 * SQL expression for an occurrence's subject id — the entity it was logged
 * against. Lives in `content.subjectId`; `parent_block_id` stays NULL, since a
 * subject can be a note page / task id the blocks FK would reject. Use everywhere
 * occurrences are filtered/grouped.
 */
export const OCCURRENCE_SUBJECT_SQL = "json_extract(content, '$.subjectId')";

export type EventPriority = "low" | "medium" | "high" | "urgent";

export interface EventItem {
  id: string;
  title: string;
  link: string;
  /** Title for the generated task; empty = inherit the event title. */
  taskTitle: string;
  /** URL for the generated task; empty = inherit the event link. */
  taskLink: string;
  priority: EventPriority;
  /** Optional expected cadence. `null` = log-only (no scheduling / materialization). */
  schedule: EventSchedule | null;
  daysBefore: number;
  /** The reminders each task it makes starts with. An event itself never reminds. */
  remind: RemindPlan | null;
  /** Prefilled place for new occurrences (autocompletes from past places too). */
  defaultPlace: string;
  /** Optional external subject this event tracks — its logs land on that entity's
      timeline instead of the event's own. `null` = the event is its own subject. */
  subjectKind: RefKind | null;
  subjectId: string | null;
  active: boolean;
  /** Occurrence key (yyyy-MM-dd) of the last task created from this thing's schedule. */
  lastMaterializedKey: string | null;
  /** Id of that task — used by the materializer's pending-gate + completion-log. */
  lastTaskId: string | null;
  /** Occurrence key already logged from the scheduled loop (dedupes completion-log). */
  lastLoggedKey: string | null;
  /** Rounds up to this day (yyyy-MM-dd) were passed over with "Skip this time". */
  skippedThrough: string | null;
  /** What an entry's amount is in, such as ₹ or km; empty = entries have no amount. */
  unit: string;
  createdAt: string;
  sortRank: string;
}

/** Shape stored in `blocks.content` for an event block (no id/sortRank). */
export type EventContent = Omit<EventItem, "id" | "sortRank">;

export type OccurrenceSource = "manual" | "task" | "schedule";

export interface Occurrence {
  id: string;
  /** Subject id — the entity this happened to. Mirror of `content.subjectId`. */
  thingId: string;
  /**
   * Subject id, stored in content. NOT `parent_block_id` — a subject can be a
   * note (page id) or task (task id), which the `blocks.parent_block_id → blocks.id`
   * FK would reject, so occurrences keep `parent_block_id` null and key off this.
   */
  subjectId: string;
  /** ISO UTC instant of when it happened. */
  at: string;
  /** What happened ("Repaired" / "Called"). Optional; free string with smart reuse. */
  action: string;
  place: string;
  note: string;
  /** How much, in the event's `unit`. */
  amount: number | null;
  source: OccurrenceSource;
  /** Kind of the subject entity — denormalized so rows render without a resolve. */
  subjectKind: RefKind;
}

export type OccurrenceContent = Omit<Occurrence, "id" | "thingId">;

const PRIORITIES: EventPriority[] = ["low", "medium", "high", "urgent"];
const SOURCES: OccurrenceSource[] = ["manual", "task", "schedule"];

/** Idempotently create the events page. Returns its id. */
export async function ensureEventsPage(): Promise<string> {
  return ensureSystemPage({ kind: "event", key: EVENTS_KEY, title: "Events" });
}

function isSchedule(value: unknown): value is EventSchedule {
  if (!value || typeof value !== "object") return false;
  const s = value as { freq?: unknown };
  switch (s.freq) {
    case "once":
      return typeof (value as { date?: unknown }).date === "string";
    case "weekly":
      return typeof (value as { weekday?: unknown }).weekday === "number";
    case "monthly":
      return typeof (value as { day?: unknown }).day === "number";
    case "yearly": {
      const v = value as { month?: unknown; day?: unknown };
      return typeof v.month === "number" && typeof v.day === "number";
    }
    case "interval":
      return typeof (value as { days?: unknown }).days === "number";
    default:
      return false;
  }
}

/** Parse a `blocks.content` string into event content, tolerating malformed rows. */
export function parseEventContent(raw: string | null | undefined): EventContent {
  const fallback: EventContent = {
    title: "",
    link: "",
    taskTitle: "",
    taskLink: "",
    priority: "medium",
    schedule: null,
    daysBefore: 3,
    remind: null,
    defaultPlace: "",
    subjectKind: null,
    subjectId: null,
    active: true,
    lastMaterializedKey: null,
    lastTaskId: null,
    lastLoggedKey: null,
    skippedThrough: null,
    unit: "",
    createdAt: "",
  };
  try {
    const parsed = JSON.parse(raw ?? "{}") as Partial<EventContent>;
    return {
      title: typeof parsed.title === "string" ? parsed.title : "",
      link: typeof parsed.link === "string" ? parsed.link : "",
      taskTitle: typeof parsed.taskTitle === "string" ? parsed.taskTitle : "",
      taskLink: typeof parsed.taskLink === "string" ? parsed.taskLink : "",
      priority: PRIORITIES.includes(parsed.priority as EventPriority) ? (parsed.priority as EventPriority) : "medium",
      schedule: isSchedule(parsed.schedule) ? parsed.schedule : null,
      daysBefore: typeof parsed.daysBefore === "number" && parsed.daysBefore >= 0 ? Math.floor(parsed.daysBefore) : 3,
      remind: parseRemind(parsed.remind),
      defaultPlace: typeof parsed.defaultPlace === "string" ? parsed.defaultPlace : "",
      subjectKind: typeof parsed.subjectKind === "string" && REF_KIND_SET.has(parsed.subjectKind) ? (parsed.subjectKind as RefKind) : null,
      subjectId: typeof parsed.subjectId === "string" && parsed.subjectId ? parsed.subjectId : null,
      active: parsed.active !== false,
      lastMaterializedKey: typeof parsed.lastMaterializedKey === "string" ? parsed.lastMaterializedKey : null,
      lastTaskId: typeof parsed.lastTaskId === "string" ? parsed.lastTaskId : null,
      lastLoggedKey: typeof parsed.lastLoggedKey === "string" ? parsed.lastLoggedKey : null,
      skippedThrough: typeof parsed.skippedThrough === "string" ? parsed.skippedThrough : null,
      unit: typeof parsed.unit === "string" ? parsed.unit : "",
      createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : "",
    };
  } catch {
    return fallback;
  }
}

/** Parse a `blocks.content` string into occurrence content, tolerating malformed rows. */
export function parseOccurrenceContent(raw: string | null | undefined): OccurrenceContent {
  const fallback: OccurrenceContent = { at: "", action: "", place: "", note: "", amount: null, source: "manual", subjectKind: "event", subjectId: "" };
  try {
    const parsed = JSON.parse(raw ?? "{}") as Partial<OccurrenceContent>;
    return {
      at: typeof parsed.at === "string" ? parsed.at : "",
      action: typeof parsed.action === "string" ? parsed.action : "",
      place: typeof parsed.place === "string" ? parsed.place : "",
      note: typeof parsed.note === "string" ? parsed.note : "",
      amount: typeof parsed.amount === "number" ? parsed.amount : null,
      source: SOURCES.includes(parsed.source as OccurrenceSource) ? (parsed.source as OccurrenceSource) : "manual",
      subjectKind: typeof parsed.subjectKind === "string" && REF_KIND_SET.has(parsed.subjectKind) ? (parsed.subjectKind as RefKind) : "event",
      subjectId: typeof parsed.subjectId === "string" ? parsed.subjectId : "",
    };
  } catch {
    return fallback;
  }
}

export interface CreateEventInput {
  /** Pre-generated block id — lets the caller navigate to the new event before
      this write lands, so no empty card flashes in the list first. */
  id?: string;
  title?: string;
  link?: string;
  tags?: string[];
  priority?: EventPriority;
  schedule?: EventSchedule | null;
  daysBefore?: number;
  remind?: RemindPlan | null;
  defaultPlace?: string;
  unit?: string;
}

/**
 * Append a new recurring thing. Returns its block id. Everything defaults, so
 * `createEvent()` makes a blank, log-only thing to edit inline (no schedule until
 * the user adds one; the materializer skips it while it has no title/schedule).
 */
export async function createEvent(input: CreateEventInput = {}): Promise<string> {
  const pageId = await ensureEventsPage();
  const userId = await getCurrentUserId();
  const id = input.id ?? uuidv4();
  const now = new Date().toISOString();
  const sortRank = await nextSortRank(pageId, EVENT_BLOCK_TYPE);
  const content: EventContent = {
    title: input.title?.trim() ?? "",
    link: input.link?.trim() ?? "",
    taskTitle: "",
    taskLink: "",
    priority: input.priority ?? "medium",
    schedule: input.schedule ?? null,
    daysBefore: input.daysBefore != null ? Math.max(0, Math.floor(input.daysBefore)) : 3,
    remind: input.remind ?? null,
    defaultPlace: input.defaultPlace?.trim() ?? "",
    subjectKind: null,
    subjectId: null,
    active: true,
    lastMaterializedKey: null,
    lastTaskId: null,
    lastLoggedKey: null,
    skippedThrough: null,
    unit: input.unit?.trim() ?? "",
    createdAt: now,
  };
  await db.execute(
    `INSERT INTO blocks (id, user_id, page_id, parent_block_id, type, content, sort_rank, updated_at)
     VALUES (?, ?, ?, NULL, ?, ?, ?, ?)`,
    [id, userId, pageId, EVENT_BLOCK_TYPE, JSON.stringify(content), sortRank, now],
  );
  if (input.tags?.length) await setEntityTags(id, "event", input.tags);
  return id;
}

/** Overwrite a thing's editable fields (materialization bookkeeping untouched). */
export async function updateEvent(
  id: string,
  patch: Partial<Pick<EventContent, "title" | "link" | "taskTitle" | "taskLink" | "priority" | "schedule" | "daysBefore" | "remind" | "defaultPlace" | "unit" | "subjectKind" | "subjectId">> & { tags?: string[] },
): Promise<void> {
  // Tags live in entity_tags.
  if (patch.tags !== undefined) await setEntityTags(id, "event", patch.tags);
  const { tags: _ignored, ...contentPatch } = patch;
  if (Object.keys(contentPatch).length === 0) return;
  const current = await readEventContent(id);
  if (!current) return;
  // A skip was of a round of the old schedule.
  await writeEventContent(id, { ...current, ...contentPatch, ...(contentPatch.schedule !== undefined && { skippedThrough: null }) });
}

/** Flip a thing's active flag (pausing stops materialization). */
export async function toggleActive(id: string): Promise<void> {
  const current = await readEventContent(id);
  if (!current) return;
  await writeEventContent(id, { ...current, active: !current.active });
}

/**
 * Record that an occurrence was materialized into a task. For a one-off, also
 * deactivate. Used only by the materializer.
 */
export async function markMaterialized(id: string, key: string, taskId: string): Promise<void> {
  const current = await readEventContent(id);
  if (!current) return;
  await writeEventContent(id, {
    ...current,
    lastMaterializedKey: key,
    lastTaskId: taskId,
    active: current.schedule?.freq === "once" ? false : current.active,
  });
}

/** Mark that the scheduled loop has logged an occurrence for `key` (dedupe gate). */
export async function markLogged(id: string, key: string): Promise<void> {
  const current = await readEventContent(id);
  if (!current) return;
  await writeEventContent(id, { ...current, lastLoggedKey: key });
}

/** Set the scheduler's own fields: to skip a round, or for an Undo of what it did since. */
export async function restoreScheduleSlot(
  id: string,
  slot: Partial<Pick<EventContent, "lastTaskId" | "lastMaterializedKey" | "lastLoggedKey" | "skippedThrough" | "active">>,
): Promise<void> {
  const current = await readEventContent(id);
  if (!current) return;
  await writeEventContent(id, { ...current, ...slot });
}

/**
 * Point the complete→log slot at a manually generated task (see
 * `generateTaskForEvent`). Unlike `markMaterialized` it never deactivates a
 * `once` event — an ad-hoc task shouldn't retire the schedule. The `manual:`
 * key prefix keeps the completion log firing (it differs from `lastLoggedKey`)
 * and tells the reconciler to log that completion as source "task", not "schedule".
 */
export async function markTaskGenerated(id: string, taskId: string): Promise<void> {
  const current = await readEventContent(id);
  if (!current) return;
  await writeEventContent(id, { ...current, lastTaskId: taskId, lastMaterializedKey: `manual:${taskId}` });
}

export async function deleteEvent(id: string): Promise<void> {
  await db.execute(`DELETE FROM blocks WHERE id = ? OR (type = ? AND ${OCCURRENCE_SUBJECT_SQL} = ?)`, [id, OCCURRENCE_BLOCK_TYPE, id]);
  await deleteEntityEdges(id);
  await deleteEntityTags(id);
}

// ─── Occurrences ─────────────────────────────────────────────────────────────

export interface LogOccurrenceInput {
  /** When it happened: now if left out, no date at all if null. */
  at?: string | Date | null;
  action?: string;
  place?: string;
  note?: string;
  amount?: number | null;
  source?: OccurrenceSource;
  /** Kind of the subject entity (defaults to "event" — a standalone tracked thing). */
  subjectKind?: RefKind;
  /** Optional deterministic id — an auto-log derives one per (subject, key) so a
      concurrent or replayed reconciler pass can't double-log (INSERT OR IGNORE). */
  id?: string;
}

/** Record that a thing happened. Returns the occurrence block id. */
export async function logOccurrence(thingId: string, input: LogOccurrenceInput = {}): Promise<string> {
  const pageId = await ensureEventsPage();
  const userId = await getCurrentUserId();
  const id = input.id ?? uuidv4();
  const nowIso = new Date().toISOString();
  const at = input.at instanceof Date ? input.at.toISOString() : input.at;
  const sortRank = await nextSortRank(pageId, OCCURRENCE_BLOCK_TYPE);
  const content: Omit<OccurrenceContent, "at"> & { at?: string } = {
    // Left out when there is no date: SQLite's MIN skips a missing one, but would
    // take an empty string for the first time the thing happened.
    at: at === null ? undefined : at || nowIso,
    action: input.action?.trim() ?? "",
    place: input.place?.trim() ?? "",
    note: input.note?.trim() ?? "",
    amount: input.amount ?? null,
    source: input.source ?? "manual",
    subjectKind: input.subjectKind ?? "event",
    subjectId: thingId,
  };
  // parent_block_id stays NULL: the subject may be a note/task (not a block), so
  // the blocks_parent_block_id_fkey would reject it. Subject lives in content.
  // OR IGNORE: a caller-supplied deterministic id makes a replayed auto-log a no-op.
  await db.execute(
    `INSERT OR IGNORE INTO blocks (id, user_id, page_id, parent_block_id, type, content, sort_rank, updated_at)
     VALUES (?, ?, ?, NULL, ?, ?, ?, ?)`,
    [id, userId, pageId, OCCURRENCE_BLOCK_TYPE, JSON.stringify(content), sortRank, nowIso],
  );
  return id;
}

export async function updateOccurrence(id: string, patch: Partial<OccurrenceContent>): Promise<void> {
  const row = await db.getOptional<{ content: string | null }>(`SELECT content FROM blocks WHERE id = ? LIMIT 1`, [id]);
  if (!row) return;
  const next = { ...parseOccurrenceContent(row.content), ...patch };
  await db.execute(`UPDATE blocks SET content = ?, updated_at = ${SQL_UTC_NOW_EXPRESSION} WHERE id = ?`, [
    JSON.stringify(next),
    id,
  ]);
}

export async function deleteOccurrence(id: string): Promise<void> {
  await db.execute(`DELETE FROM blocks WHERE id = ?`, [id]);
}

/** Days before its due date that an event's task is made: early enough for the first of its reminders. */
export const taskLead = ({ daysBefore, remind }: Pick<EventContent, "daysBefore" | "remind">) => Math.max(daysBefore, remind?.start ?? 0);

/**
 * Delete every occurrence logged against a subject entity, and a task's reminders. Call from each app's
 * delete path (note/bookmark/task/quote) so a deleted subject leaves no orphan
 * occurrences — there is no shared cross-app delete chokepoint. Events already
 * cascade their own occurrences via `deleteEvent`.
 */
export async function deleteSubjectOccurrences(subjectId: string): Promise<void> {
  await db.execute(`DELETE FROM blocks WHERE type IN (?, ?) AND ${OCCURRENCE_SUBJECT_SQL} = ?`, [OCCURRENCE_BLOCK_TYPE, REMINDER_BLOCK_TYPE, subjectId]);
}

// ─── Stats (pure) ──────────────────────────────────────────────────────────

/** An aggregate over a subject's entries. */
export interface ThingLog {
  count: number;
  /** How many different days they fall on. */
  days: number;
  firstAt: string | null;
  lastAt: string | null;
}

export interface ThingStats {
  count: number;
  lastAt: string | null;
  /** Explicit cadence if set, else the average gap between the days it was logged on. */
  expectedGapDays: number | null;
}

const MS_PER_DAY = 86_400_000;

/** Days it must have been logged on before its usual gap says anything is late. */
const DAYS_TO_KNOW_A_GAP = 3;
/** Usual gaps without an entry after which it has stopped, rather than being late. */
const GAPS_UNTIL_STOPPED = 5;

/**
 * How an event, or another app's item with entries of its own, stands: its log in
 * numbers, when it is next due, and the pill that says so. Pure.
 *
 * `openTask` is the date of a task it made that is still to do. Until that is done it
 * is the round that counts, however late, not the one after it. With no schedule the
 * usual gap decides, once there are enough days to know one and until it has clearly stopped.
 */
export function eventStanding(
  event: Pick<EventContent, "schedule" | "active" | "lastMaterializedKey" | "skippedThrough"> | null,
  log: ThingLog | undefined,
  openTask: Date | null | undefined,
  now: Date,
): { stats: ThingStats; next: Date | null; due: DueStatus | null } {
  const { count = 0, days = 0, firstAt = null, lastAt = null } = log ?? {};
  const schedule = event?.schedule ?? null;
  const gap = days >= 2 && firstAt && lastAt ? Math.max(1, (Date.parse(lastAt) - Date.parse(firstAt)) / (days - 1) / MS_PER_DAY) : null;
  const since = lastAt ? (now.getTime() - Date.parse(lastAt)) / MS_PER_DAY : null;
  const overdue = !schedule && days >= DAYS_TO_KNOW_A_GAP && gap !== null && since !== null && since > Math.max(gap * 1.15, gap + 1) && since <= gap * GAPS_UNTIL_STOPPED;
  const next = openTask ?? (schedule && event?.active ? nextScheduledOccurrence(schedule, now, event.lastMaterializedKey, lastAt ? new Date(lastAt) : null, event.skippedThrough) : null);
  return {
    stats: { count, lastAt, expectedGapDays: schedule?.freq === "interval" ? schedule.days : gap },
    next,
    due: dueStatus(overdue, next, now),
  };
}

// ─── internals ───────────────────────────────────────────────────────────────

async function readEventContent(id: string): Promise<EventContent | null> {
  const row = await db.getOptional<{ content: string | null }>(`SELECT content FROM blocks WHERE id = ? LIMIT 1`, [id]);
  return row ? parseEventContent(row.content) : null;
}

async function writeEventContent(id: string, content: EventContent): Promise<void> {
  await db.execute(`UPDATE blocks SET content = ?, updated_at = ${SQL_UTC_NOW_EXPRESSION} WHERE id = ?`, [
    JSON.stringify(content),
    id,
  ]);
}

