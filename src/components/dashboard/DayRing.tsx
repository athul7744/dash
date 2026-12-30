import type { ReactNode } from "react";

import { arcPath, describeRing, hourRuns, nowPoint, RING } from "@/lib/dashboard/day-ring";
import { itemColor } from "@/lib/shared/item-colors";

const MARKS = [
  { x: 170, y: 55, text: "noon" },
  { x: 49, y: 175, text: "6" },
  { x: 288, y: 175, text: "18" },
  { x: 170, y: 296, text: "midnight" },
];

/**
 * Today's hours around the greeting. It reads the tracker's own cells and colours
 * but is not for painting; the plain grey stretches are hours with nothing in them,
 * and the dot is the time now. While they load, a light goes round the band.
 */
export function DayRing({
  hours,
  colorMap,
  now,
  isLoading,
  children,
}: {
  hours: (string | null)[];
  colorMap: Record<string, string>;
  now: Date;
  isLoading: boolean;
  children: ReactNode;
}) {
  const runs = hourRuns(hours);
  const dot = nowPoint(now);

  return (
    <div className="relative mx-auto size-[340px] shrink-0 max-[375px]:[zoom:0.84] sm:[zoom:1.18]">
      <svg
        role="img"
        aria-label={isLoading ? "Your day as a ring, loading" : describeRing(runs)}
        viewBox={`0 0 ${RING.size} ${RING.size}`}
        className="block size-full"
      >
        {isLoading ? (
          <path d={arcPath({ start: 0, end: 24 })} fill="var(--muted)" fillRule="evenodd" />
        ) : (
          runs.map((run) => (
            <path
              key={run.start}
              data-activity={run.activity ?? ""}
              d={arcPath(run)}
              fillRule="evenodd"
              fill={run.activity ? itemColor(colorMap[run.activity]).hex : "var(--muted)"}
              stroke={run.activity ? undefined : "var(--border)"}
            />
          ))
        )}
        {MARKS.map((mark) => (
          <text key={mark.text} x={mark.x} y={mark.y} textAnchor="middle" className="fill-muted-foreground font-serif text-[13px]">
            {mark.text}
          </text>
        ))}
        {/* The boot skeleton is drawn ahead of time, when "now" was another hour. */}
        {isLoading ? null : <circle data-slot="now" cx={dot.x} cy={dot.y} r="9" fill="var(--foreground)" stroke="var(--background)" strokeWidth="4" />}
      </svg>
      {isLoading ? <div data-slot="ring-sweep" aria-hidden className="ring-sweep absolute inset-0" /> : null}
      <div className="absolute inset-[62px] flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}
