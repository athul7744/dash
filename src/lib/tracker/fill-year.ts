import { v4 as uuidv4 } from "uuid";

import { db } from "@/lib/powersync/db";
import { getCurrentUserId } from "@/lib/shared/auth";
import { flushAllUpdates } from "@/lib/shared/debounced-update";

/** Rows in one statement: enough to be quick, few enough to stay a small one. */
const CHUNK = 500;

/** One hour to add. `start` is local clock time written as UTC, like every time log. */
export interface FilledHour {
  id: string;
  start: string;
}

/** The clock hours from one to another, over midnight when the end comes first. The same hour twice is none. */
export function hoursFromTo(from: number, to: number): number[] {
  return Array.from({ length: (to - from + 24) % 24 }, (_, i) => (from + i) % 24);
}

/** Every one of these hours in the year, as instants. */
export function yearHours(year: number, hours: readonly number[]): string[] {
  const starts: string[] = [];
  const inOrder = [...hours].sort((a, b) => a - b);
  for (let day = Date.UTC(year, 0, 1); day < Date.UTC(year + 1, 0, 1); day += 86_400_000) {
    for (const hour of inOrder) starts.push(new Date(day + hour * 3_600_000).toISOString());
  }
  return starts;
}

/** Which of the year's hours have nothing tracked in them. Anything still being saved is saved first. */
export async function emptyHours(year: number, hours: readonly number[]): Promise<string[]> {
  await flushAllUpdates();
  // Bounded by the date alone: text with a "T" after it would leave out a 1 January row spelt with a space.
  const rows = await db.getAll<{ start: string }>("SELECT start_timestamp AS start FROM time_logs WHERE start_timestamp >= ? AND start_timestamp < ?", [
    `${year}-01-01`,
    `${year + 1}-01-01`,
  ]);
  // By hour and not by text: synced rows spell the same instant differently.
  const taken = new Set(rows.map(({ start }) => Math.floor(Date.parse(start) / 3_600_000)));
  return yearHours(year, hours).filter((start) => !taken.has(Date.parse(start) / 3_600_000));
}

/** Tracks an activity in these hours, all of them or none. */
export async function addHours(activity: string, hours: readonly FilledHour[]): Promise<void> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error("There is no account to save to");
  const now = new Date().toISOString();
  await db.writeTransaction(async (tx) => {
    for (let i = 0; i < hours.length; i += CHUNK) {
      await tx.execute(
        `INSERT INTO time_logs (id, user_id, activity_name, start_timestamp, duration_minutes, created_at)
         SELECT json_extract(value, '$.id'), ?, ?, json_extract(value, '$.start'), 60, ? FROM json_each(?)`,
        [userId, activity, now, JSON.stringify(hours.slice(i, i + CHUNK))],
      );
    }
  });
}

/** Fills the year's empty hours, and gives back what it takes to undo that and do it again. */
export async function fillYear(activity: string, year: number, hours: readonly number[]) {
  const added = (await emptyHours(year, hours)).map((start) => ({ id: uuidv4(), start }));
  await addHours(activity, added);
  return {
    count: added.length,
    // Not an hour that has been given another activity since.
    undo: async () => {
      await flushAllUpdates();
      await db.writeTransaction(async (tx) => {
        for (let i = 0; i < added.length; i += CHUNK) {
          await tx.execute("DELETE FROM time_logs WHERE activity_name = ? AND id IN (SELECT value FROM json_each(?))", [
            activity,
            JSON.stringify(added.slice(i, i + CHUNK).map(({ id }) => id)),
          ]);
        }
      });
    },
    redo: async () => {
      // Hours tracked in the meantime keep what they were given.
      const empty = new Set(await emptyHours(year, hours));
      await addHours(activity, added.filter(({ start }) => empty.has(start)));
    },
  };
}
