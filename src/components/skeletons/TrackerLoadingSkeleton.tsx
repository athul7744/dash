"use client";

import { AppHeader } from "@/components/AppHeader";
import { WeekViewSkeleton } from "@/components/tracker/WeekViewSkeleton";
import { YearActivityGridSkeleton, YearRatingGridSkeleton } from "@/components/tracker/YearGridSkeletons";
import { Skeleton } from "@/components/ui/skeleton";
import { HEADER_ACTION } from "@/components/ui/tool-button";
import { getApp } from "@/lib/shared/apps";

const trackerApp = getApp("tracker");

type TrackerView = "week" | "activity" | "mood";

/**
 * Full-page tracker skeleton. Shared by the route `loading.tsx` (navigation
 * fallback) and the cold-start boot skeleton so both look identical. `view`
 * selects the content shape so a refresh on Activity/Mood shows the matching
 * skeleton instead of the Week one.
 */
export function TrackerLoadingSkeleton({ view = "week" }: { view?: TrackerView }) {
  return (
    <div className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-background">
      <AppHeader
        app={trackerApp}
        actions={["w-16", "w-12"].map((width) => (
          <div key={width} className={HEADER_ACTION}>
            <Skeleton className="size-[17px] rounded" />
            <Skeleton className={`h-4 max-xl:hidden ${width}`} />
          </div>
        ))}
      />

      {/* The tab strip, laid over the header's line as the real one is. */}
      <div className="relative z-20 -mt-px flex shrink-0 items-center justify-between gap-4 border-b border-border bg-background px-4 sm:mt-0 sm:h-[54px] sm:items-end sm:px-6">
        <div className="flex w-full sm:-ml-3 sm:w-auto">
          {["w-12", "w-16", "w-12"].map((width, i) => (
            <div key={i} className="flex h-11 flex-1 items-center justify-center gap-2 sm:flex-none sm:px-6">
              <Skeleton className="size-[17px] rounded" />
              <Skeleton className={`h-4 ${width}`} />
            </div>
          ))}
        </div>
        {view === "week" ? <Skeleton className="hidden h-6 w-72 self-center sm:block" /> : null}
      </div>

      <div className="min-w-0 flex-1 overflow-hidden">
        <div className="mx-auto max-w-7xl px-3 pt-4 sm:px-6 sm:pt-5">
          {view === "activity" ? <YearActivityGridSkeleton /> : view === "mood" ? <YearRatingGridSkeleton /> : <WeekViewSkeleton />}
        </div>
      </div>
    </div>
  );
}
