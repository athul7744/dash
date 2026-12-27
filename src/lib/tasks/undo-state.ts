import { deleteOccurrence, logOccurrence } from "@/lib/events/events";
import { trackCompletionLog } from "@/lib/events/materialize";
import { parseRefTokens } from "@/lib/links/tokens";
import type { Task } from "@/lib/powersync/AppSchema";
import { debouncedUpdate } from "@/lib/shared/debounced-update";
import { logger } from "@/lib/shared/logger";

/** What a task's state was before a change, with everything needed to put it back. */
interface TaskStateRecord {
  id: string;
  state: string;
  completedAt: string | null;
}

/**
 * Longer than a write that is already on its way needs to land, so the restore
 * is compared with what that write left behind and not with the row before it.
 */
const RESTORE_DELAY_MS = 100;

/**
 * Record a task's state. `state` is what the card shows, which can be ahead of
 * the saved row for a second after a tick.
 */
export function recordTaskState(task: Task, state: string = task.state ?? "pending"): TaskStateRecord {
  const saved = state === (task.state ?? "pending");
  return {
    id: task.id,
    state,
    completedAt: saved ? (task.completed_at ?? null) : state === "completed" ? new Date().toISOString() : null,
  };
}

/**
 * Put tasks back exactly as recorded.
 *
 * It always writes, whatever the card last saw: an Undo is usually pressed after
 * the change was saved and the card has left the list, so the card's own copy of
 * the row says nothing changed.
 */
export function restoreTaskStates(records: readonly TaskStateRecord[]): void {
  for (const { id, state, completedAt } of records) {
    debouncedUpdate(id, "state", state, "tasks", RESTORE_DELAY_MS);
    debouncedUpdate(id, "completed_at", completedAt, "tasks", RESTORE_DELAY_MS);
  }
}

/**
 * Call as a task is completed; returns what takes it all back: the states of the
 * task and its subtasks, the occurrences logged for events its title links, and
 * the one the scheduler logs if it runs while Undo is still on screen.
 */
export function trackTaskCompletion(
  taskId: string,
  before: readonly TaskStateRecord[],
  logged: readonly Promise<string>[],
): () => Promise<void> {
  const scheduled = trackCompletionLog(taskId);
  // Undo may never be pressed, and a rejection nobody waits for is an error of its own.
  scheduled.catch((error) => logger.error("Failed to read the task's schedule", error));

  return async () => {
    restoreTaskStates(before);
    for (const result of await Promise.allSettled(logged)) {
      if (result.status === "fulfilled") await deleteOccurrence(result.value);
    }
    await (await scheduled)();
  };
}

/** Completing a task that links events in its title counts as doing them: log each. */
export function logLinkedEvents(title: string | null | undefined): Promise<string>[] {
  const logged = parseRefTokens(title ?? "").flatMap((tok) =>
    tok.kind === "event" && tok.id ? [logOccurrence(tok.id, { source: "task" })] : [],
  );
  // Only an Undo waits for these, and it may never come.
  logged.forEach((log) => log.catch((error) => logger.error("Failed to log the linked event", error)));
  return logged;
}
