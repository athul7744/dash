/**
 * How a day's 24 hours are drawn and painted, apart from any layout.
 *
 * The week and Day grids share these: which neighbouring hours read as one block,
 * which hours a drag covers, and what a brush does to the hour it lands on.
 */

/** The brush that clears hours instead of filling them. */
export const ERASER_BRUSH = "__eraser__";

export interface HourSlot {
  hour: number;
  /** What fills the hour; null when nothing was tracked. */
  activity: string | null;
  /** First hour of its block: it carries the label and the rounded start. */
  startsRun: boolean;
  /** Last hour of its block. */
  endsRun: boolean;
  /** How many hours the whole block lasts. */
  length: number;
}

/**
 * Join neighbouring hours of the same activity into blocks. Empty hours join each
 * other too, so an untracked stretch is one hatched patch.
 *
 * `perRow` is how many hours sit side by side: a block cannot continue around the
 * end of a row, so it closes there and a new one, with its own label, opens below.
 */
export function joinHours(activityAt: (hour: number) => string | null | undefined, perRow = 24): HourSlot[] {
  const activities = Array.from({ length: 24 }, (_, hour) => activityAt(hour) || null);
  const slots: HourSlot[] = [];

  for (let start = 0; start < 24; ) {
    const rowEnd = Math.min(24, (Math.floor(start / perRow) + 1) * perRow);
    let end = start + 1;
    while (end < rowEnd && activities[end] === activities[start]) end++;
    for (let hour = start; hour < end; hour++) {
      slots.push({
        hour,
        activity: activities[start],
        startsRun: hour === start,
        endsRun: hour === end - 1,
        length: end - start,
      });
    }
    start = end;
  }

  return slots;
}

/**
 * The hours a drag covers in moving from one to the next, both ends included. A
 * fast finger reports hour 3 and then hour 9; the ones between were crossed too.
 */
export function hoursBetween(from: number | null, to: number): number[] {
  if (from === null) return [to];
  const first = Math.min(from, to);
  return Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => first + i);
}

/**
 * What a stroke writes, settled once by the hour it starts on: the brush's
 * activity, or nothing when that hour already holds it, so a second tap undoes the
 * first. `undefined` means no brush is picked up and nothing may be painted.
 */
export function strokeInk(brush: string | null | undefined, current: string | null | undefined): string | null | undefined {
  if (!brush) return undefined;
  if (brush === ERASER_BRUSH || brush === current) return null;
  return brush;
}

/**
 * The hour under a point, from the hour area's box. Worked out rather than asked
 * of the DOM, so a finger that strays into the next column, past the last hour or
 * under a floating bar keeps painting the day it started in.
 */
export function hourAtPoint(
  point: { x: number; y: number },
  box: { left: number; top: number; width: number; height: number },
  perRow: number,
  /** How many hours the box holds; counted from its first. */
  count = 24,
): number {
  const rows = count / perRow;
  const clampIndex = (ratio: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor(ratio * count)));
  const column = clampIndex((point.x - box.left) / (box.width || 1), perRow);
  const row = clampIndex((point.y - box.top) / (box.height || 1), rows);
  return row * perRow + column;
}
