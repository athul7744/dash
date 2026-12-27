/** What a pill takes beyond its text (padding, dot, gap), counted in characters. */
const PILL_CHROME = 6;

/**
 * Break a list of pills into two rows of about the same width, keeping their
 * order, so a phone scrolls the least distance to reach the last one. Fewer than
 * four fit on one line and stay there.
 */
export function splitPillRows<T>(items: readonly T[], textLength: (item: T) => number): T[][] {
  if (items.length < 4) return [[...items]];
  const widths = items.map((item) => textLength(item) + PILL_CHROME);
  const total = widths.reduce((sum, width) => sum + width, 0);

  let best = 1;
  let bestLongest = Infinity;
  let first = 0;
  for (let split = 1; split < items.length; split++) {
    first += widths[split - 1];
    const longest = Math.max(first, total - first);
    if (longest < bestLongest) {
      bestLongest = longest;
      best = split;
    }
  }
  return [items.slice(0, best), items.slice(best)];
}
