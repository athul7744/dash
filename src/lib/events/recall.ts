/**
 * What an event card and its page say about an event at a glance: how often it
 * happens, when it is next due, and the shape of its last year. Pure and DB-free
 * (like `schedule.ts`), so the test suite can exercise it without PowerSync.
 */
import { differenceInCalendarDays, differenceInCalendarMonths, format, startOfMonth, subDays, subMonths } from "date-fns";

/** A usual gap, in the unit a person would use for it. */
export function describeGap(days: number): { n: string; unit: string } {
  const [n, unit] =
    days < 14 ? [Math.max(0.1, days), "day"] : days < 60 ? [days / 7, "week"] : days < 365 ? [days / 30.44, "month"] : [days / 365.25, "year"];
  const text = String(Number(n.toFixed(1)));
  return { n: text, unit: text === "1" ? unit : `${unit}s` };
}

export interface DueStatus {
  tone: "late" | "soon" | "later";
  label: string;
}

/**
 * The one due pill an event gets: how far off its next date is, or how late it is.
 * "Overdue" is for an event with no date to go by, whose usual gap has passed.
 */
export function dueStatus(overdue: boolean, next: Date | null, now: Date): DueStatus | null {
  if (!next) return overdue ? { tone: "late", label: "Overdue" } : null;
  const days = differenceInCalendarDays(next, now);
  if (days < 0) return { tone: "late", label: `${-days} ${days === -1 ? "day" : "days"} late` };
  if (days === 0) return { tone: "soon", label: "Due today" };
  if (days === 1) return { tone: "soon", label: "Due tomorrow" };
  return { tone: "later", label: days <= 60 ? `In ${days} days` : `Due ${format(next, days < 300 ? "MMM d" : "MMM yyyy")}` };
}

/** An entry's amount in the event's unit: ₹1,200 or 5.5 km. */
export function formatAmount(amount: number, unit: string): string {
  const number = amount.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (/^\p{Sc}$/u.test(unit)) return `${unit}${number}`;
  return unit ? `${number} ${unit}` : number;
}

/** What was typed as an amount, or null when it isn't one. */
export function parseAmount(text: string): number | null {
  const plain = text.replace(/[,\s]/g, "");
  return /^\d*\.?\d+$|^\d+\.$/.test(plain) ? Number(plain) : null;
}

/** How many days an entry was made on, counted in an aggregate over a subject's entries. */
export const OCCURRENCE_DAYS_SQL = "COUNT(DISTINCT date(json_extract(content, '$.at'), 'localtime'))";

export const RECALL_MONTHS = 12;

/**
 * A day no entry in the bars is older than, as `yyyy-MM-dd`. A day early, so the
 * gap between UTC and local time can't cut one off.
 */
export function recallSince(now: Date): string {
  return format(subDays(startOfMonth(subMonths(now, RECALL_MONTHS - 1)), 1), "yyyy-MM-dd");
}

/**
 * How often each thing happened in each of the last twelve months, oldest first.
 * The month is the entry's own local one: a clock change means today's offset is
 * not the offset it was logged under.
 */
export function countByMonth(entries: { thing: string | null; at: string | null }[], now: Date): Map<string, number[]> {
  const map = new Map<string, number[]>();
  for (const { thing, at } of entries) {
    const day = at ? new Date(at) : null;
    if (!thing || !day || Number.isNaN(day.getTime())) continue;
    const slot = RECALL_MONTHS - 1 - differenceInCalendarMonths(now, day);
    if (slot < 0 || slot >= RECALL_MONTHS) continue;
    const months = map.get(thing) ?? Array<number>(RECALL_MONTHS).fill(0);
    months[slot] += 1;
    map.set(thing, months);
  }
  return map;
}
