import { useState } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { useMounted } from "@/hooks/use-mounted";
import { cn } from "@/lib/shared/utils";

/** Where a placeholder day's blocks begin, as [first hour, hours]. */
const BLOCKS: [number, number][] = [
  [0, 7],
  [9, 8],
  [19, 3],
];

/**
 * Stands in for `TimeGrid`, in each of its three layouts. The real one picks by
 * media query; this renders before that can be asked, so CSS picks.
 */
export function TimeGridSkeleton({ rows = 7 }: { rows?: number }) {
  const days = Array.from({ length: rows }, (_, day) => day);
  const mounted = useMounted();
  // The wide column is today's, and the week starts on a Monday. Prerendered HTML
  // cannot know today, so there every column is equal, and stays so once hydrated:
  // the columns move once, when the real grid comes, and not twice.
  const [wide] = useState(() => (mounted ? (new Date().getDay() + 6) % 7 : null));

  return (
    <div aria-hidden>
      {rows > 1 ? (
        <div className="flex gap-[3px] sm:hidden">
          <div className="w-[22px] shrink-0" />
          {days.map((day) => (
            <div key={day} className={day === wide ? "w-[122px] shrink-0" : "min-w-0 flex-1"}>
              <Skeleton className="mb-1.5 h-[82px] w-full rounded-[14px]" />
              {BLOCKS.map(([start, length], index) => (
                <div
                  key={start}
                  className="rounded-[7px] bg-muted"
                  style={{ height: length * 21, marginTop: (start - (index > 0 ? BLOCKS[index - 1][0] + BLOCKS[index - 1][1] : 0)) * 21 }}
                />
              ))}
              <div style={{ height: 2 * 21 }} />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-6 gap-y-1 sm:hidden">
          {Array.from({ length: 24 }, (_, hour) => (
            <div key={hour} className={cn("h-12", BLOCKS.some(([start, length]) => hour >= start && hour < start + length) ? "bg-muted" : "bg-muted/40")} />
          ))}
        </div>
      )}

      <div className="hidden sm:block">
        <div className="mb-1.5 h-[17px]" />
        <div className="space-y-1">
          {days.map((day) => (
            <div key={day} className="flex items-center gap-2.5">
              <Skeleton className="h-[42px] w-32 shrink-0 rounded-xl" />
              <div className="grid h-[42px] min-w-0 flex-1" style={{ gridTemplateColumns: "repeat(24, minmax(0, 1fr))" }}>
                {BLOCKS.map(([start, length]) => (
                  <div key={start} className="rounded-[7px] bg-muted" style={{ gridColumn: `${start + 1 + (day % 2)} / span ${length - (day % 2)}`, gridRow: 1 }} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
