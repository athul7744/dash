"use client";

import { AppHeader } from "@/components/AppHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { getApp } from "@/lib/shared/apps";

const eventsApp = getApp("events");

/**
 * Full-page skeleton for the event detail view. Used by the `[id]/loading.tsx`
 * navigation fallback and while the single-event query settles. Mirrors the
 * detail layout: hero, the two stat cards, the half-year card, the two actions,
 * and the log.
 */
export function EventDetailLoadingSkeleton() {
  return (
    <div className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-background">
      <AppHeader app={eventsApp} back="/events" />
      <div className="flex-1 overflow-y-auto overflow-x-hidden">
        <div className="mx-auto max-w-2xl px-[var(--app-gutter-x)] pt-[18px] sm:pt-7 lg:max-w-7xl">
          <Skeleton className="mt-2 mb-6 h-5 w-16 max-sm:hidden" />
          <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:items-start lg:gap-10">
            {/* left: overview */}
            <div className="min-w-0">
              <Skeleton className="my-0.5 h-4 w-36" />
              <div className="mt-1 flex h-[61px] items-center sm:h-[78px]">
                <Skeleton className="h-10 w-3/5 sm:h-12" />
              </div>
              <div className="mt-3 flex h-11 items-center sm:h-8">
                <Skeleton className="h-5 w-44" />
              </div>
              <Skeleton className="mt-1 h-6 w-16 rounded-[7px]" />
              <Skeleton className="mt-3.5 h-5 w-full" />
              <Skeleton className="mt-1 mb-[22px] h-5 w-1/2 lg:hidden" />
              <div className="mt-5 grid grid-cols-2 gap-2.5">
                {Array.from({ length: 2 }, (_, i) => (
                  <Skeleton key={i} className="h-[82px] rounded-[18px]" />
                ))}
              </div>
              <Skeleton className="mt-2.5 h-[182px] rounded-[18px] sm:h-auto sm:aspect-[620/188]" />
              <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                <Skeleton className="h-[46px] rounded-full" />
                <Skeleton className="h-[46px] rounded-full" />
              </div>
              <Skeleton className="mt-2.5 h-14 rounded-[18px]" />
            </div>

            {/* right: log */}
            <div className="mt-7 min-w-0 lg:mt-0">
              <Skeleton className="mb-2.5 h-4 w-16" />
              {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className="flex h-[52px] items-center gap-3 border-t border-border">
                  <Skeleton className="h-4 w-[74px] shrink-0" />
                  <Skeleton className="h-4 flex-1" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
