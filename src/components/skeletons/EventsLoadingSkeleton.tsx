"use client";

import { AppHeader } from "@/components/AppHeader";
import { PACKED_COLUMNS } from "@/components/motion/LeavingItems";
import { Skeleton, SkeletonWave } from "@/components/ui/skeleton";
import { getApp } from "@/lib/shared/apps";
import { cn } from "@/lib/shared/utils";

const eventsApp = getApp("events");

function EventCardBone() {
  return (
    <div className="mb-3 rounded-[18px] border border-border bg-card py-4 pr-3 pl-4 sm:mb-[18px]">
      <div className="flex items-center gap-3">
        <Skeleton className="size-[38px] shrink-0 rounded-[11px]" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-5 w-3/5" />
          <Skeleton className="h-3.5 w-24" />
        </div>
        <Skeleton className="h-11 w-[74px] shrink-0 rounded-full sm:h-10" />
      </div>
      <Skeleton className="mt-3.5 h-4 rounded-[5px]" />
      <div className="mt-1.5 flex h-11 items-center gap-2 sm:mt-2 sm:h-8">
        <Skeleton className="h-3.5 w-40" />
        <Skeleton className="ml-auto h-6 w-16 rounded-full" />
      </div>
      <Skeleton className="mt-1.5 h-6 w-14 rounded-[7px]" />
    </div>
  );
}

/**
 * Full-page events skeleton. Shared by the route `loading.tsx` (navigation
 * fallback) and the cold-start boot skeleton so both look identical. Mirrors
 * the /events page: the tab control and tag filter in the header, then the cards.
 */
export function EventsLoadingSkeleton() {
  return (
    <div className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-background">
      <AppHeader app={eventsApp} mainAction={{ label: "New event", onClick: () => {}, disabled: true }}>
        <div className="flex items-center gap-2">
          <Skeleton className="h-12 rounded-full max-sm:flex-1 sm:h-11 sm:w-[23rem]" />
          <Skeleton className="ml-auto size-11 shrink-0 rounded-xl sm:h-9 sm:w-20" />
        </div>
      </AppHeader>
      <div className="flex-1 overflow-y-auto overflow-x-hidden">
        <div className="mx-auto max-w-7xl px-[var(--app-gutter-x)] pt-5 sm:pt-7">
          <div className="mb-3 flex h-[21px] items-center sm:mb-4">
            <Skeleton className="h-4 w-28" />
          </div>
          <SkeletonWave className={cn(PACKED_COLUMNS, "gap-x-[18px]")}>
            {Array.from({ length: 6 }, (_, i) => (
              <EventCardBone key={i} />
            ))}
          </SkeletonWave>
        </div>
      </div>
    </div>
  );
}
