"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { addDays, format, startOfWeek, subWeeks } from "date-fns";

const CELL = 11;
const STRIDE = 13;
const WEEKS = 53;
const WIDTH = WEEKS * STRIDE - (STRIDE - CELL);
const HEIGHT = 7 * STRIDE - (STRIDE - CELL);

/** Intensity → fill opacity for a day's occurrence count. */
function levelOpacity(count: number): number {
  return count === 1 ? 0.7 : count === 2 ? 0.85 : 1;
}

/**
 * The last year of one thing, as a card: weekday rows × week columns, each cell
 * tinted by how many times it happened that day. It scales with its column on a
 * desktop; a phone is too narrow for that, so there it scrolls sideways, starting
 * at this week. The month names sit outside the SVG to keep their size.
 */
export function EventHeatmap({ dates, className }: { dates: string[]; className?: string }) {
  const { cells, marks, total } = useMemo(() => {
    const counts = new Map<string, number>();
    for (const iso of dates) {
      if (!iso) continue;
      const key = format(new Date(iso), "yyyy-MM-dd");
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const today = new Date();
    const start = subWeeks(startOfWeek(today, { weekStartsOn: 0 }), WEEKS - 1);
    const cells: { key: string; col: number; row: number; count: number; day: Date }[] = [];
    const marks: { col: number; label: string }[] = [];
    let total = 0;
    for (let col = 0; col < WEEKS; col++) {
      for (let row = 0; row < 7; row++) {
        const day = addDays(start, col * 7 + row);
        // Days still to come are left out, so the last column shows where today is.
        if (day > today) break;
        const key = format(day, "yyyy-MM-dd");
        const count = counts.get(key) ?? 0;
        total += count;
        cells.push({ key, col, row, count, day });
        // A month is named over the first week that starts in it, and the last
        // few weeks belong to "Now".
        if (row === 0 && day.getDate() <= 7 && col < WEEKS - 4) marks.push({ col, label: format(day, "MMM") });
      }
    }
    return { cells, marks, total };
  }, [dates]);

  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, []);

  return (
    <section className={className}>
      <div className="rounded-[18px] border border-border bg-card p-4">
        <div className="mb-3.5 flex items-baseline justify-between gap-3">
          <h2 className="font-heading text-[17px] leading-none font-bold">A year of this</h2>
          <span className="text-[13px] text-muted-foreground">
            {total} {total === 1 ? "time" : "times"}
          </span>
        </div>
        <div ref={scroller} className="overflow-x-auto overscroll-x-contain">
          <div className="max-sm:w-[687px]">
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} width="100%" className="block" role="img" aria-label={`Happened ${total} ${total === 1 ? "time" : "times"} in the last year`}>
              {cells.map(({ key, col, row, count, day }) => (
                <rect
                  key={key}
                  x={col * STRIDE}
                  y={row * STRIDE}
                  width={CELL}
                  height={CELL}
                  rx={2.5}
                  className="transition-[fill,fill-opacity] duration-500"
                  fill={count > 0 ? "var(--app-accent)" : "var(--accent)"}
                  fillOpacity={count > 0 ? levelOpacity(count) : 1}
                >
                  <title>{`${format(day, "PP")} · ${count} time${count === 1 ? "" : "s"}`}</title>
                </rect>
              ))}
            </svg>
            <div aria-hidden className="relative mt-2 h-4 text-xs text-muted-foreground">
              {marks.map((m) => (
                <span key={m.col} className="absolute" style={{ left: `${((m.col * STRIDE) / WIDTH) * 100}%` }}>
                  {m.label}
                </span>
              ))}
              <span className="absolute right-0">Now</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
