"use client";

import { AppHeader } from "@/components/AppHeader";
import { Skeleton, SkeletonWave } from "@/components/ui/skeleton";
import { trashApp } from "@/lib/shared/destinations";

/** The page's column, its lists and their rows, shared with the page. */
export const TRASH_PAGE = "mx-auto max-w-3xl px-[var(--app-gutter-x)] pt-3 pb-[calc(var(--app-bar-top)+2.5rem)] sm:pt-7 sm:pb-16";
export const TRASH_ROW = "flex min-h-[66px] items-center gap-3 border-t border-border py-1.5 first:border-t-0";
export const TRASH_LIST = "overflow-hidden rounded-[18px] border border-border bg-card pr-1.5 pl-3.5";

/** The trash on a cold start. The page itself shows `TrashListSkeleton` under its live header. */
export function TrashLoadingSkeleton() {
  return (
    <div className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-background">
      <AppHeader app={trashApp} back="/" />
      <div className={`${TRASH_PAGE} w-full`}>
        <TrashListSkeleton />
      </div>
    </div>
  );
}

export function TrashListSkeleton() {
  return (
    <>
      <div className="mb-3 flex h-11 items-center">
        <Skeleton className="h-4 w-20" />
      </div>
      <div className="mb-2.5 flex h-[21px] items-center">
        <Skeleton className="h-4 w-24" />
      </div>
      <SkeletonWave className={TRASH_LIST}>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className={TRASH_ROW}>
            <Skeleton className="size-9 shrink-0 rounded-[10px]" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3 w-28" />
            </div>
            <Skeleton className="mr-3 h-4 w-28 rounded-full" />
          </div>
        ))}
      </SkeletonWave>
    </>
  );
}
