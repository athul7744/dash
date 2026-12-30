"use client";

import { useCallback } from "react";

import { useCompletedToast } from "@/hooks/use-completed-toast";
import type { Task } from "@/lib/powersync/AppSchema";
import { db } from "@/lib/powersync/db";
import { logger } from "@/lib/shared/logger";
import { setTaskState } from "@/lib/tasks/tasks";
import { logLinkedEvents, recordTaskState, trackTaskCompletion } from "@/lib/tasks/undo-state";

/**
 * Completes a task shown outside the Tasks page: its subtasks with it, the events its
 * title links logged, and the toast with Undo. `onUndone` puts back what the surface
 * shows, on Undo and when completing it failed.
 */
export function useCompleteTask(): (task: Task, onUndone: () => void) => void {
  const completedToast = useCompletedToast();
  return useCallback(
    (task, onUndone) => {
      const undo = db.getAll<Task>("SELECT * FROM tasks WHERE parent_id = ?", [task.id]).then((subtasks) => {
        const before = [task, ...subtasks].map((t) => recordTaskState(t));
        const takeBack = trackTaskCompletion(task.id, before, logLinkedEvents(task.title));
        for (const { id, state } of before) if (state !== "completed") setTaskState(id, "completed");
        return takeBack;
      });
      undo.catch((error) => {
        logger.error("Failed to complete a task", error);
        onUndone();
      });
      completedToast(task.title, () => {
        onUndone();
        undo.then((run) => run()).catch((error) => logger.error("Failed to undo completing a task", error));
      });
    },
    [completedToast],
  );
}
