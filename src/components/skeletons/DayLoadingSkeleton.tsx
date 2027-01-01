"use client";

import { AppHeader } from "@/components/AppHeader";
import { TimeGridSkeleton } from "@/components/tracker/TimeGridSkeleton";
import { ToolbarSkeleton } from "@/components/tracker/WeekViewSkeleton";
import { Skeleton, SkeletonWave } from "@/components/ui/skeleton";
import { dayApp } from "@/lib/shared/destinations";

/**
 * Cold-start and route skeleton for `/day/<yyyy-MM-dd>`, in the page's own order:
 * the weekday and its buttons, the journal, the day's card, the hours, a list.
 *
 * It carries its own shell, as the tracker and tasks skeletons do: on a cold boot
 * this renders *instead of* the layout's `<main>` (see PowerSyncProvider).
 */
export function DayLoadingSkeleton() {
  return (
    <div className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-background">
      <AppHeader app={dayApp} back="/" />
      <div className="mx-auto w-full min-w-0 max-w-3xl space-y-[26px] overflow-x-hidden px-[var(--app-gutter-x)] pt-[18px] pb-40 sm:pt-7">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-2.5">
            <Skeleton className="h-8 w-44" />
            <Skeleton className="h-4 w-36" />
          </div>
          <div className="flex shrink-0 items-center gap-3 pr-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="size-6 rounded-full" />
            ))}
          </div>
        </div>

        <DayBodySkeleton />
      </div>
    </div>
  );
}

/** Everything under the date. The page shows it too, until the whole day has been read. */
export function DayBodySkeleton() {
  return (
    <>
      <section>
        <Skeleton className="mb-3.5 h-3 w-20" />
        <div className="space-y-2.5">
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </section>

      <section>
        <Skeleton className="mb-3 h-3 w-20" />
        <div className="rounded-[18px] border border-border bg-card p-4">
          <div className="flex h-[46px] items-center gap-1.5">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="size-[38px] rounded-full" />
            ))}
          </div>
          <Skeleton className="mt-4 h-9 w-40" />
          <Skeleton className="mt-4 h-3 w-full rounded-md" />
          <div className="mt-4 grid grid-cols-2 gap-x-5 gap-y-2.5">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-4" />
            ))}
          </div>
        </div>
      </section>

      <section>
        <Skeleton className="mb-3 h-3 w-16" />
        <div className="mb-3 max-sm:-mr-4">
          <ToolbarSkeleton phoneRows={1} />
        </div>
        <TimeGridSkeleton rows={1} />
      </section>

      <section>
        <Skeleton className="mb-3 h-3 w-16" />
        <SkeletonWave className="rounded-[18px] border border-border bg-card">
          {Array.from({ length: 3 }, (_, row) => (
            <div key={row} className="flex h-[60px] items-center gap-3 px-3.5">
              <Skeleton className="size-[34px] shrink-0 rounded-[10px]" />
              <Skeleton className="h-4 min-w-0 flex-1" />
              <Skeleton className="h-3.5 w-12 shrink-0" />
            </div>
          ))}
        </SkeletonWave>
      </section>
    </>
  );
}
