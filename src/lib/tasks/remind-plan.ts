import { addDays, format, isSameDay, set, startOfDay } from "date-fns";

/** When to be told of a task before it is due. It ends the day before: on the day itself there is the list of what is due. */
export interface RemindPlan {
  /** Days before the due date of the first one. */
  start: number;
  /** Days from one to the next; 0 for only the first. */
  every: number;
  /** Clock time, "HH:mm". */
  at: string;
}

export const DEFAULT_REMIND: RemindPlan = { start: 3, every: 1, at: "09:00" };
export const MAX_REMIND_DAYS = 365;

const whole = (value: unknown, least: number) => (typeof value === "number" && Number.isInteger(value) && value >= least && value <= MAX_REMIND_DAYS ? value : null);

export function parseRemind(value: unknown): RemindPlan | null {
  const { start, every, at } = (value ?? {}) as Partial<Record<keyof RemindPlan, unknown>>;
  const [from, gap] = [whole(start, 1), whole(every, 0)];
  return from !== null && gap !== null && typeof at === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(at) ? { start: from, every: gap, at } : null;
}

/** Each reminder, first to last. The Android app has the same rule in Kotlin. */
export function remindTimes({ start, every, at }: RemindPlan, due: Date): Date[] {
  const [hours, minutes] = at.split(":").map(Number);
  const times: Date[] = [];
  for (let days = start; days > 0; days -= every || start) times.push(set(addDays(startOfDay(due), -days), { hours, minutes }));
  return times;
}

const MAX_NAMED = 3;

/** What is still to come, in words. */
export function describeRemind(plan: RemindPlan, due: Date, now: Date): string {
  const left = remindTimes(plan, due).filter((time) => time > now);
  if (left.length === 0) return "None left before it’s due.";
  const names = left.slice(0, MAX_NAMED).map((time) => (isSameDay(time, now) ? "today" : format(time, "EEE d MMM"))).join(", ");
  const more = left.length - MAX_NAMED;
  return `${left.length} ${left.length === 1 ? "reminder" : "reminders"}: ${names}${more > 0 ? ` and ${more} more` : ""}.`;
}
