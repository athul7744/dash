import { v5 as uuidv5 } from "uuid";

import { REMINDER_BLOCK_TYPE } from "@/lib/events/events";
import { ensureSystemPage } from "@/lib/notes/notes";
import { SYSTEM_PAGE_NAMESPACE } from "@/lib/notes/system-pages";
import { db } from "@/lib/powersync/db";
import { getCurrentUserId } from "@/lib/shared/auth";
import { getNextRank } from "@/lib/shared/ranked-order";
import type { RemindPlan } from "@/lib/tasks/remind-plan";

/**
 * A task's reminders are a block on a page of Dash's own, so they sync with no column
 * added to `tasks`. The id follows from the task's: one per task, the same on every device.
 */
export const taskRemindersId = (taskId: string) => uuidv5(`${taskId}:reminders`, SYSTEM_PAGE_NAMESPACE);

/** Null takes them away. */
export async function setTaskReminders(taskId: string, plan: RemindPlan | null): Promise<void> {
  const id = taskRemindersId(taskId);
  if (!plan) {
    await db.execute("DELETE FROM blocks WHERE id = ?", [id]);
    return;
  }
  const content = JSON.stringify({ subjectId: taskId, ...plan });
  const now = new Date().toISOString();
  const userId = await getCurrentUserId();
  const pageId = await ensureSystemPage({ kind: "reminder", key: "log", title: "Reminders", createStarterBlock: false });
  // In one go: a second change can come before the first has made the row.
  await db.writeTransaction(async (tx) => {
    if (await tx.getOptional("SELECT id FROM blocks WHERE id = ?", [id])) {
      await tx.execute("UPDATE blocks SET content = ?, updated_at = ? WHERE id = ?", [content, now, id]);
      return;
    }
    await tx.execute(
      "INSERT INTO blocks (id, user_id, page_id, parent_block_id, type, content, sort_rank, updated_at) VALUES (?, ?, ?, NULL, ?, ?, ?, ?)",
      [id, userId, pageId, REMINDER_BLOCK_TYPE, content, getNextRank(), now],
    );
  });
}
