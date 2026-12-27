import type { ReactNode } from "react";

import { TimeGridSkeleton } from "@/components/tracker/TimeGridSkeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/shared/utils";

/** Stands in for `ActivityToolbar`: the eraser, then one or two rows of pills. */
export function ToolbarSkeleton({ phoneRows = 2 }: { phoneRows?: 1 | 2 }) {
  return (
    <div className="flex items-start gap-2 overflow-hidden">
      <Skeleton className={cn("h-10 w-11 shrink-0 rounded-full", phoneRows === 2 && "max-sm:h-[88px]")} />
      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row">
        {Array.from({ length: phoneRows }, (_, row) => (
          <div key={row} className="flex w-max gap-2 sm:contents">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-10 shrink-0 rounded-full" style={{ width: 88 + (((row * 4 + i) * 13) % 36) }} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function WidgetCard({ className, children }: { className?: string; children?: ReactNode }) {
  return (
    <div className={cn("rounded-[18px] border border-border bg-card p-4", className)}>
      <div className="mb-3 flex h-7 items-center gap-2">
        <Skeleton className="size-[17px] rounded" />
        <Skeleton className="h-4 w-16" />
      </div>
      {children}
    </div>
  );
}

function WidgetsSkeleton() {
  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        {[0, 1].map((card) => (
          <WidgetCard key={card}>
            <Skeleton className="mb-3 h-9 w-20" />
            <Skeleton className="mb-3 h-4 w-24" />
            <div className="grid h-[76px] grid-cols-7 items-end gap-[5px]">
              {Array.from({ length: 7 }, (_, i) =>
                card === 0 ? (
                  <Skeleton key={i} className="rounded-md" style={{ height: `${50 + ((i * 17) % 40)}%` }} />
                ) : (
                  <Skeleton key={i} className="mx-auto aspect-square w-full max-w-6 rounded-full" />
                ),
              )}
            </div>
          </WidgetCard>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <WidgetCard className="min-h-[258px] p-3">
          <Skeleton className="mx-auto size-44 rounded-full" />
        </WidgetCard>
        <WidgetCard className="min-h-[258px] p-3">
          <div className="grid h-[190px] grid-cols-7 items-end gap-[5px]">
            {Array.from({ length: 7 }, (_, i) => (
              <Skeleton key={i} className="rounded-md" style={{ height: `${30 + ((i * 23) % 70)}%` }} />
            ))}
          </div>
        </WidgetCard>
      </div>
      <WidgetCard>
        <Skeleton className="h-7 w-full rounded-[9px]" />
        <Skeleton className="mt-4 h-4 w-3/5" />
      </WidgetCard>
    </div>
  );
}

/** Mirrors `WeekJournalDiary`: one row a day, the date beside its entry. */
function WeeklyJournalSkeleton() {
  return (
    <div className="rounded-[18px] border border-border bg-card px-4 pt-4 pb-1.5">
      <div className="mb-1 flex h-7 items-center gap-2">
        <Skeleton className="size-[17px] rounded" />
        <Skeleton className="h-4 w-20" />
      </div>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className={cn("grid grid-cols-[2.5rem_minmax(0,1fr)] gap-7 py-3", i > 0 && "border-t border-border")}>
          <Skeleton className="h-11 w-8" />
          <div className="space-y-2 pt-0.5">
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Everything the tracker's week view shows, before its data. */
export function WeekViewSkeleton() {
  return (
    <>
      <div className="mb-4 max-sm:-mr-3 sm:mb-[18px]">
        <ToolbarSkeleton />
      </div>
      <TimeGridSkeleton />
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <WidgetsSkeleton />
        </div>
        <div className="min-w-0">
          <WeeklyJournalSkeleton />
        </div>
      </div>
    </>
  );
}
