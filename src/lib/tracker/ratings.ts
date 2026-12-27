import { v4 as uuidv4 } from "uuid";

import { db } from "@/lib/powersync/db";
import { getCurrentUserId } from "@/lib/shared/auth";
import { cancelExecute, cancelUpdate, debouncedExecute, debouncedUpdate } from "@/lib/shared/debounced-update";

/** The last mood asked of each day, so a slower lookup for an earlier tap can tell it was overtaken. */
const requested = new Map<string, symbol>();

/**
 * Save a day's mood, or clear it with null. Rapid taps on one day coalesce.
 *
 * The saved row is asked of the database, not taken from the caller: what a screen
 * has loaded trails the last write, and a day must never get two rows.
 *
 * `rating_date` is the LOCAL calendar date, unlike `time_logs`, which is UTC-naive.
 */
export async function setDailyRating(dateKey: string, score: number | null): Promise<void> {
  const insertKey = `daily-rating:${dateKey}`;
  const request = Symbol();
  requested.set(dateKey, request);
  cancelExecute(insertKey);

  const [userId, saved] = await Promise.all([
    getCurrentUserId(),
    db.getOptional<{ id: string; score: number | null }>("SELECT id, score FROM daily_ratings WHERE rating_date = ? LIMIT 1", [dateKey]),
  ]);
  if (requested.get(dateKey) !== request) return;
  requested.delete(dateKey);

  if (!saved) {
    if (score === null) return;
    debouncedExecute(
      `INSERT INTO daily_ratings (id, user_id, rating_date, score, created_at) VALUES (?, ?, ?, ?, datetime('now'))`,
      [uuidv4(), userId, dateKey, score],
      insertKey,
    );
    return;
  }

  const deleteKey = `daily-rating:${saved.id}`;
  cancelExecute(deleteKey);
  if (score !== null && score !== saved.score) {
    debouncedUpdate(saved.id, "score", score, "daily_ratings");
    return;
  }
  cancelUpdate(saved.id, "score", "daily_ratings");
  if (score === null) debouncedExecute("DELETE FROM daily_ratings WHERE id = ?", [saved.id], deleteKey);
}
