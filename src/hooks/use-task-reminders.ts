"use client";

import { useCachedQuery } from "@/hooks/use-cached-query";
import { parseRemind, type RemindPlan } from "@/lib/tasks/remind-plan";
import { taskRemindersId } from "@/lib/tasks/task-reminders";

/** A task's reminders, or null. */
export function useTaskReminders(taskId: string): RemindPlan | null {
  const { data } = useCachedQuery<{ content: string | null }>("SELECT content FROM blocks WHERE id = ?", [taskRemindersId(taskId)]);
  try {
    return parseRemind(JSON.parse(data[0]?.content ?? "null"));
  } catch {
    return null;
  }
}
