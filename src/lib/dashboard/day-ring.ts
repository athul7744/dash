/**
 * The geometry of the ring on Dash: one day's 24 hours as a clock face, noon at
 * the top and midnight at the bottom, running clockwise. Pure, so the edges that
 * break an arc (a day that is all one thing, a day with nothing in it) are tested
 * without drawing anything.
 */

export const HOURS_IN_DAY = 24;

/** The drawing's own units; the SVG scales them. */
export const RING = { size: 340, outer: 166, inner: 136, gap: 3 } as const;

const CENTER = RING.size / 2;

/** Consecutive hours holding the same activity, or the same nothing (`null`). */
interface HourRun {
  start: number;
  /** Exclusive, so the last run of a day ends at 24. */
  end: number;
  activity: string | null;
}

/** Join equal neighbours. The two ends of the day never join: they are different midnights. */
export function hourRuns(hours: readonly (string | null)[]): HourRun[] {
  const runs: HourRun[] = [];
  hours.forEach((activity, hour) => {
    const last = runs[runs.length - 1];
    if (last && last.activity === activity) last.end = hour + 1;
    else runs.push({ start: hour, end: hour + 1, activity });
  });
  return runs;
}

const angleOf = (hour: number) => (hour / HOURS_IN_DAY) * Math.PI * 2;

/** The point `radius` out from the centre at `angle`, measured clockwise from the bottom. */
function pointAt(radius: number, angle: number) {
  return { x: CENTER - radius * Math.sin(angle), y: CENTER + radius * Math.cos(angle) };
}

const xy = ({ x, y }: { x: number; y: number }) => `${x.toFixed(1)} ${y.toFixed(1)}`;

function circle(radius: number) {
  const bottom = pointAt(radius, 0);
  const top = pointAt(radius, Math.PI);
  return `M${xy(bottom)} A${radius} ${radius} 0 0 1 ${xy(top)} A${radius} ${radius} 0 0 1 ${xy(bottom)} Z`;
}

/**
 * The band a run fills. Both ends are trimmed by the same distance rather than
 * the same angle, so the gap between two runs has parallel sides. A run that is
 * the whole day has no ends: an arc back to its own start draws nothing, so it
 * comes out as two circles, to be filled with the even-odd rule.
 */
export function arcPath({ start, end }: Pick<HourRun, "start" | "end">): string {
  const { outer, inner, gap } = RING;
  if (end - start >= HOURS_IN_DAY) return `${circle(outer)} ${circle(inner)}`;

  const edge = (radius: number) => {
    const trim = Math.asin(gap / radius);
    const from = angleOf(start) + trim;
    const to = angleOf(end) - trim;
    return { from: pointAt(radius, from), to: pointAt(radius, to), large: to - from > Math.PI ? 1 : 0 };
  };
  const out = edge(outer);
  const back = edge(inner);
  return (
    `M${xy(out.from)} A${outer} ${outer} 0 ${out.large} 1 ${xy(out.to)} ` +
    `L${xy(back.to)} A${inner} ${inner} 0 ${back.large} 0 ${xy(back.from)} Z`
  );
}

/** Where the dot for the current time sits: the middle of the band. */
export function nowPoint(now: Date): { x: number; y: number } {
  return pointAt((RING.outer + RING.inner) / 2, angleOf(now.getHours() + now.getMinutes() / 60));
}

const clock = (hour: number) => `${String(hour % HOURS_IN_DAY).padStart(2, "0")}:00`;

/** The ring in words, for anyone who can't see it. */
export function describeRing(runs: readonly HourRun[]): string {
  const logged = runs.filter((run) => run.activity !== null);
  const total = logged.reduce((sum, run) => sum + run.end - run.start, 0);
  if (total === 0) return "Your day as a ring. Nothing logged yet.";
  const parts = logged.map((run) => `${run.activity} ${clock(run.start)} to ${clock(run.end)}`);
  return `Your day as a ring, ${total} of ${HOURS_IN_DAY} hours logged. ${parts.join(", ")}.`;
}
