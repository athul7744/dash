"use client";

import type { ReactNode } from "react";

import { ActivityYearInsightsSkeleton } from "@/components/tracker/year-insights";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/shared/utils";

/** The year picker's outline, for the cold boot, which has no year to show yet. */
function YearSelectBone() {
  return <Skeleton className="h-10 w-[92px] shrink-0 rounded-full" />;
}

function PillBones({ count }: { count: number }) {
  return Array.from({ length: count }, (_, i) => (
    <Skeleton key={i} className="h-10 shrink-0 rounded-full" style={{ width: 84 + ((i * 17) % 40) }} />
  ));
}

/**
 * Stands in for `YearActivityGrid`: the picker and the pills, then six weeks of
 * day rows, edge to edge on a phone and in the framed scroller above that.
 */
export function YearActivityGridSkeleton({ headerLeft = <YearSelectBone /> }: { headerLeft?: ReactNode }) {
  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-hidden">
        {headerLeft}
        <PillBones count={7} />
      </div>
      <div className="flex flex-col items-center gap-4 lg:flex-row lg:items-start lg:justify-center lg:gap-6">
        <div className="w-full pt-[22px] sm:w-[540px] sm:rounded-[18px] sm:border sm:border-border sm:bg-card sm:px-2">
          {Array.from({ length: 42 }, (_, row) => (
            <div key={row} className="flex h-[14px] items-start sm:h-5">
              <span className="w-[30px] shrink-0 sm:w-11">
                {row % 5 === 0 ? <Skeleton className="h-3 w-5" /> : null}
              </span>
              {/* One strip per day, cut into hours by a mask: 24 boxes a row would be a
                  thousand elements for a placeholder. */}
              <span
                className={cn("h-3 flex-1 sm:h-[17px]", row % 3 === 0 ? "bg-muted" : "bg-muted/60")}
                style={{ maskImage: "repeating-linear-gradient(90deg, #000 0 calc(100% / 24 - 2px), transparent 0 calc(100% / 24))" }}
              />
            </div>
          ))}
        </div>
        <ActivityYearInsightsSkeleton />
      </div>
    </div>
  );
}

/** Stands in for `YearRatingGrid`: the picker and the pills, then twelve month cards. */
export function YearRatingGridSkeleton({ headerLeft = <YearSelectBone /> }: { headerLeft?: ReactNode }) {
  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-hidden">
        {headerLeft}
        <PillBones count={5} />
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {Array.from({ length: 12 }, (_, month) => (
          <div key={month} className="rounded-[18px] border border-border bg-card px-[11px] pt-3 pb-2.5 sm:p-4">
            <Skeleton className="mb-2.5 h-4 w-10" />
            <div className="mb-1 h-4" />
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: 35 }, (_, i) => (
                <span key={i} className="mx-auto aspect-square w-full max-w-6 rounded-full bg-muted" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
