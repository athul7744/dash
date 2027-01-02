import { v5 as uuidv5 } from "uuid";

import { db } from "@/lib/powersync/db";
import { getCurrentUserId } from "@/lib/shared/auth";
import { SYSTEM_PAGE_NAMESPACE, systemPageId } from "@/lib/notes/system-pages";
import { dueOccurrence, keyDay, nextScheduledOccurrence, occurrenceKey } from "@/lib/events/schedule";
import {
  deleteOccurrence,
  logOccurrence,
  markLogged,
  markMaterialized,
  restoreScheduleSlot,
  markTaskGenerated,
  taskLead,
  parseEventContent,
  EVENT_BLOCK_TYPE,
  EVENTS_KEY,
  OCCURRENCE_BLOCK_TYPE,
  OCCURRENCE_SUBJECT_SQL,
  type EventContent,
  type OccurrenceSource,
} from "@/lib/events/events";
import type { Task } from "@/lib/powersync/AppSchema";
import { flushExecutes, flushUpdate } from "@/lib/shared/debounced-update";
import { purgeEntity, restoreEntity, softDeleteEntity } from "@/lib/shared/trash";
import { createTask } from "@/lib/tasks/create-task";
import { parseRemind } from "@/lib/tasks/remind-plan";
import { taskRemindersId } from "@/lib/tasks/task-reminders";

/** An event's tag ids — membership lives in `entity_tags`, not `content.tags`. */
async function eventTagIds(eventId: string): Promise<string[]> {
  const rows = await db.getAll<{ tag_id: string }>(
    `SELECT tag_id FROM entity_tags WHERE entity_id = ? AND entity_kind = 'event'`,
    [eventId],
  );
  return rows.map((r) => r.tag_id);
}

/**
 * Manually spawn a one-off task from an event, on demand — the user-fired
 * counterpart to the scheduler. Copies the event's title / link / tags / priority
 * (due today) and wires the task into the same complete→log slot the reconciler
 * watches, so finishing it logs an occurrence (source "task"), exactly like a
 * scheduled task. Works for log-only events too. Returns the new task id, or null
 * if the event is missing or untitled.
 */
export async function generateTaskForEvent(eventId: string): Promise<string | null> {
  const row = await db.getOptional<{ content: string | null }>(
    `SELECT content FROM blocks WHERE id = ? AND type = ? AND deleted_at IS NULL LIMIT 1`,
    [eventId, EVENT_BLOCK_TYPE],
  );
  if (!row) return null;
  const thing = parseEventContent(row.content);
  if (!thing.title.trim()) return null;

  const taskId = await createTask({
    title: thing.taskTitle.trim() || thing.title,
    link: thing.taskLink.trim() || thing.link || null,
    dueDate: new Date(),
    tags: await eventTagIds(eventId),
    priority: thing.priority,
  });
  await markTaskGenerated(eventId, taskId);
  return taskId;
}

/**
 * Client-side reconciler for scheduled Events. Fired on mount (dashboard +
 * /events) — there is no server cron. Idempotent and StrictMode-safe. Two jobs:
 *
 *  1. **Complete → log.** If a thing's last materialized task is now `completed`
 *     and that occurrence hasn't been logged yet, record an occurrence (source
 *     "schedule") at the task's completion time — closing the doing→record loop
 *     so last-done / cadence stay accurate and an `interval` schedule advances.
 *  2. **Due → materialize.** Turn a due schedule into a real Task, gated by
 *     `lastMaterializedKey` (no re-create after resolve), a deterministic task id
 *     (cross-device dedupe), and the pending-gate (don't stack while the previous
 *     task is still open). Log-only things (`schedule == null`) are skipped.
 *
 * Returns the number of tasks created.
 *
 * Serialized: concurrent calls (React StrictMode double-invokes the effect, and
 * the dashboard + /events can both fire it) coalesce onto one in-flight run.
 * Without this the read-then-write branches race — two passes double-log a
 * completion, and both `INSERT` the same deterministic task id (UNIQUE failure).
 */
let inFlight: Promise<number> | null = null;

export function materializeDueEvents(): Promise<number> {
  if (inFlight) return inFlight;
  inFlight = runMaterialize().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

/** Deterministic, so a duplicate pass writes the same row and never logs twice. */
const completionLogId = (subjectId: string, key: string) => uuidv5(`${subjectId}:log:${key}`, SYSTEM_PAGE_NAMESPACE);

/** The id of the task step 2 below makes for an occurrence, the same on every device. */
const scheduledTaskId = (eventId: string, key: string) => uuidv5(`${eventId}:${key}`, SYSTEM_PAGE_NAMESPACE);

/** What step 2 below gives an occurrence's task, besides its due date. */
const scheduledTaskFields = (thing: EventContent) => ({
  title: thing.taskTitle.trim() || thing.title,
  link: thing.taskLink.trim() || thing.link || null,
  priority: thing.priority,
});

/**
 * Call as a task is completed; the result undoes what the reconciler did about it,
 * if it has run in between: the occurrence step 1 below logs, and the next task
 * when step 2 has already made it. A log from an earlier completion stays.
 *
 * Once somebody has used that next task, the schedule has moved on for good, and
 * the event is left as it is, log included.
 */
export async function trackCompletionLog(taskId: string): Promise<() => Promise<void>> {
  const since = new Date().toISOString();
  const rows = await db.getAll<{ id: string; content: string | null }>(
    `SELECT id, content FROM blocks WHERE type = ? AND deleted_at IS NULL AND json_extract(content, '$.lastTaskId') = ?`,
    [EVENT_BLOCK_TYPE, taskId],
  );
  const tracked = rows.map((row) => ({ id: row.id, before: parseEventContent(row.content) })).filter(({ before }) => before.lastMaterializedKey);

  return async () => {
    await inFlight?.catch(() => {});
    for (const { id, before } of tracked) {
      const { lastMaterializedKey: key, lastLoggedKey } = before;
      const row = await db.getOptional<{ content: string | null }>(`SELECT content FROM blocks WHERE id = ? LIMIT 1`, [id]);
      if (!row || !key) continue;
      const now = parseEventContent(row.content);
      const movedOn = now.lastTaskId !== taskId;
      const nextTaskId = now.lastTaskId;

      // The next task goes only when the scheduler made it since then and nobody has
      // touched it, so that removing it loses nothing.
      if (movedOn) {
        const nextKey = now.lastMaterializedKey;
        if (!nextTaskId || !nextKey || nextTaskId !== scheduledTaskId(id, nextKey)) continue;
        // An edit still waiting to be saved counts as a touch.
        await flushExecutes();
        await flushUpdate(nextTaskId, "tasks");

        const task = await db.getOptional<Task>(`SELECT * FROM tasks WHERE id = ? LIMIT 1`, [nextTaskId]);
        if (!task || task.state !== "pending" || (task.created_at ?? "") < since) continue;
        const made = scheduledTaskFields(now);
        if (task.title !== made.title || (task.link ?? null) !== made.link || task.priority !== made.priority) continue;
        // Due at local midnight, as made: another time that day is somebody's edit.
        const [year, month, day] = nextKey.split("-").map(Number);
        if (!task.due_date || new Date(task.due_date).getTime() !== new Date(year, month - 1, day).getTime()) continue;

        const added = await db.getOptional<{ found: number }>(
          `SELECT 1 AS found WHERE EXISTS (SELECT 1 FROM tasks WHERE parent_id = ?)
             OR EXISTS (SELECT 1 FROM edges WHERE target_id = ?)
             OR EXISTS (SELECT 1 FROM blocks WHERE type = ? AND ${OCCURRENCE_SUBJECT_SQL} = ?)`,
          [nextTaskId, nextTaskId, OCCURRENCE_BLOCK_TYPE, nextTaskId],
        );
        if (added) continue;
        const tags = await db.getAll<{ tag_id: string }>(`SELECT tag_id FROM entity_tags WHERE entity_id = ? AND entity_kind = 'task'`, [nextTaskId]);
        const reminders = await db.getOptional<{ content: string }>(`SELECT content FROM blocks WHERE id = ?`, [taskRemindersId(nextTaskId)]);
        if (JSON.stringify(parseRemind(JSON.parse(reminders?.content ?? "null"))) !== JSON.stringify(now.remind)) continue;
        if (tags.map((t) => t.tag_id).sort().join() !== (await eventTagIds(id)).sort().join()) continue;
      }

      if (key !== lastLoggedKey && now.lastLoggedKey === key) await deleteOccurrence(completionLogId(before.subjectId ?? id, key));
      else if (!movedOn) continue;

      await restoreScheduleSlot(id, {
        lastTaskId: taskId,
        lastMaterializedKey: key,
        lastLoggedKey,
        // Making a one-off's task retires the event.
        ...(movedOn && now.schedule?.freq === "once" ? { active: before.active } : {}),
      });
      if (movedOn && nextTaskId) await purgeEntity("task", nextTaskId);
    }
  };
}

async function lastLogged(subjectId: string): Promise<Date | null> {
  const row = await db.getOptional<{ last: string | null }>(
    `SELECT MAX(json_extract(content, '$.at')) AS last FROM blocks WHERE type = ? AND deleted_at IS NULL AND ${OCCURRENCE_SUBJECT_SQL} = ?`,
    [OCCURRENCE_BLOCK_TYPE, subjectId],
  );
  return row?.last ? new Date(row.last) : null;
}

/**
 * Passes over an event's next round, with nothing logged: its open task goes to the trash,
 * or the task is never made. Gives the undo, or null when there is nothing to skip.
 */
export async function skipOccurrence(eventId: string): Promise<(() => Promise<void>) | null> {
  while (inFlight) await inFlight.catch(() => {});
  const read = async () => {
    const row = await db.getOptional<{ content: string | null }>(`SELECT content FROM blocks WHERE id = ? AND type = ? AND deleted_at IS NULL LIMIT 1`, [eventId, EVENT_BLOCK_TYPE]);
    return row ? parseEventContent(row.content) : null;
  };
  const isOpen = async (taskId: string) => Boolean(await db.getOptional(`SELECT id FROM tasks WHERE id = ? AND state = 'pending'`, [taskId]));
  const before = await read();
  if (!before?.schedule || before.schedule.freq === "once") return null;
  const { lastTaskId: taskId, lastMaterializedKey: key, lastLoggedKey, skippedThrough } = before;

  // An edit to the task may still wait to be saved.
  await flushExecutes();
  if (taskId) await flushUpdate(taskId, "tasks");
  const open = taskId !== null && (await isOpen(taskId));
  // A task made by hand is no round of the schedule, so it stays.
  const made = open && key !== null && !key.startsWith("manual:");
  const now = new Date();
  const next = made ? keyDay(key) : nextScheduledOccurrence(before.schedule, now, key, await lastLogged(before.subjectId ?? eventId), skippedThrough);
  if (!next) return null;
  const round = occurrenceKey(next);
  // A late interval counts on from today, or its next round could be past as well.
  const through = before.schedule.freq === "interval" && next < now ? occurrenceKey(now) : round;

  if (made) await softDeleteEntity("task", taskId);
  await restoreScheduleSlot(eventId, { skippedThrough: through, ...((made || !open) && { lastMaterializedKey: round, lastTaskId: null }) });

  return async () => {
    while (inFlight) await inFlight.catch(() => {});
    const later = await read();
    if (!later) return;
    // The round after it may have its task by now.
    const { lastTaskId: laterTask, lastMaterializedKey: laterKey } = later;
    if (laterTask && laterKey && laterTask !== taskId && laterTask === scheduledTaskId(eventId, laterKey) && (await isOpen(laterTask))) await purgeEntity("task", laterTask);
    if (made) await restoreEntity("task", taskId);
    await restoreScheduleSlot(eventId, { lastTaskId: taskId, lastMaterializedKey: key, lastLoggedKey, skippedThrough });
  };
}

async function runMaterialize(): Promise<number> {
  const userId = await getCurrentUserId();
  if (!userId) return 0;

  const pageId = systemPageId(userId, "event", EVENTS_KEY);
  const rows = await db.getAll<{ id: string; content: string | null }>(
    // Trashed events must not keep spawning tasks or logging occurrences.
    `SELECT id, content FROM blocks WHERE page_id = ? AND type = ? AND deleted_at IS NULL`,
    [pageId, EVENT_BLOCK_TYPE],
  );

  const now = new Date();
  let created = 0;

  for (const row of rows) {
    const thing = parseEventContent(row.content);
    if (!thing.title.trim()) continue;

    // The event may track an external subject; its logs land there (else itself).
    const subjectId = thing.subjectId ?? row.id;
    const subjectKind = thing.subjectKind ?? "event";

    // (1) Complete → log: the last materialized task was finished.
    if (thing.lastTaskId && thing.lastMaterializedKey && thing.lastLoggedKey !== thing.lastMaterializedKey) {
      const task = await db.getOptional<{ state: string; completed_at: string | null; updated_at: string | null }>(
        `SELECT state, completed_at, updated_at FROM tasks WHERE id = ? LIMIT 1`,
        [thing.lastTaskId],
      );
      if (task?.state === "completed") {
        // A `manual:` key marks an ad-hoc (user-generated) task — log it as
        // source "task"; a scheduled task logs as "schedule".
        const source: OccurrenceSource = thing.lastMaterializedKey.startsWith("manual:") ? "task" : "schedule";
        const occId = completionLogId(subjectId, thing.lastMaterializedKey);
        await logOccurrence(subjectId, { id: occId, at: task.completed_at ?? task.updated_at ?? now.toISOString(), source, subjectKind });
        await markLogged(row.id, thing.lastMaterializedKey);
      }
    }

    if (!thing.active || !thing.schedule) continue;

    // (2) Due → materialize. An interval schedule is anchored to the last log.
    const lastOccurrence = thing.schedule.freq === "interval" ? await lastLogged(subjectId) : null;

    const due = dueOccurrence(
      {
        schedule: thing.schedule,
        daysBefore: taskLead(thing),
        lastMaterializedKey: thing.lastMaterializedKey,
        lastOccurrence,
        skippedThrough: thing.skippedThrough,
      },
      now,
    );
    if (!due) continue;

    // Pending-gate: don't stack a new task while the previous one is still open.
    if (thing.lastTaskId) {
      const prev = await db.getOptional<{ state: string }>(`SELECT state FROM tasks WHERE id = ? LIMIT 1`, [thing.lastTaskId]);
      if (prev && prev.state === "pending") continue;
    }

    const taskId = scheduledTaskId(row.id, due.key);
    const exists = await db.getOptional<{ id: string }>(`SELECT id FROM tasks WHERE id = ? LIMIT 1`, [taskId]);
    if (!exists) {
      await createTask({
        id: taskId,
        ...scheduledTaskFields(thing),
        dueDate: due.occurrence,
        tags: await eventTagIds(row.id),
        remind: thing.remind,
      });
      created += 1;
    }

    await markMaterialized(row.id, due.key, taskId);
  }

  return created;
}
