import { db } from "@/lib/powersync/db";
import { getCurrentUserId } from "@/lib/shared/auth";
import { starterId } from "@/lib/shared/starter-id";
import { DEFAULT_ACTIVITIES } from "@/lib/tracker/activities";
import { DEFAULT_MOODS } from "@/lib/tracker/moods";

/**
 * The ready-made activities and moods. They are offered, never added unasked:
 * an account that already has its own would otherwise get a second set, which
 * the server refuses (one activity per name, one mood per value).
 */
export function missingStarters(
  activities: readonly { name: string | null }[],
  moods: readonly { value: number | null }[],
) {
  const names = new Set(activities.map((a) => (a.name ?? "").trim().toLowerCase()));
  const values = new Set(moods.map((m) => m.value));
  return {
    activities: DEFAULT_ACTIVITIES.filter((a) => !names.has(a.name.toLowerCase())),
    moods: DEFAULT_MOODS.filter((m) => !values.has(m.value)),
  };
}

/** Adds the starters this device doesn't have yet, and says how many of each. */
export async function addStarters(): Promise<{ activities: number; moods: number }> {
  const userId = await getCurrentUserId();
  if (!userId) return { activities: 0, moods: 0 };
  return db.writeTransaction(async (tx) => {
    const missing = missingStarters(
      await tx.getAll<{ name: string | null }>("SELECT name FROM activity_types"),
      await tx.getAll<{ value: number | null }>("SELECT value FROM moods"),
    );
    for (const a of missing.activities) {
      await tx.execute(
        `INSERT INTO activity_types (id, user_id, name, color, category, created_at) VALUES (?, ?, ?, ?, ?, datetime('now'))`,
        [starterId(), userId, a.name, a.color, a.category],
      );
    }
    for (const m of missing.moods) {
      await tx.execute(
        `INSERT INTO moods (id, user_id, label, color, value, created_at) VALUES (?, ?, ?, ?, ?, datetime('now'))`,
        [starterId(), userId, m.label, m.color, m.value],
      );
    }
    return { activities: missing.activities.length, moods: missing.moods.length };
  });
}
