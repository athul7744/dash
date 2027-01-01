"use client";

import { Flag } from "lucide-react";

import { AppHeader } from "@/components/AppHeader";
import { ManageTagsLink } from "@/components/tasks/ManageTagsLink";
import { Skeleton } from "@/components/ui/skeleton";
import { yearApp } from "@/lib/shared/destinations";

/** The year page on a cold start. The page itself shows `YearTimelineSkeleton` under its live header. */
export function YearLoadingSkeleton() {
  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-background">
      <AppHeader app={yearApp} back="/" mainAction={{ label: "Mark today", icon: Flag, onClick: () => {}, disabled: true }} actions={<ManageTagsLink />} />
      <div className="flex-1 overflow-hidden px-[var(--app-gutter-x)] pt-5 sm:pt-8">
        <div className="mx-auto max-w-4xl">
          <YearTimelineSkeleton />
        </div>
      </div>
    </div>
  );
}

/** One year: its figure, its count, and two months of highlights. */
export function YearTimelineSkeleton() {
  return (
    <div>
      <Skeleton className="my-1 h-14 w-36" />
      <Skeleton className="mt-2.5 mb-1 h-4 w-48" />
      {[2, 3].map((count) => (
        <div key={count} className="mt-7">
          <div className="flex items-center gap-3">
            <Skeleton className="h-5 w-28" />
          </div>
          <div className="mt-2">
            {Array.from({ length: count }, (_, row) => (
              <div key={row} className="flex gap-3.5 py-3">
                <Skeleton className="size-[46px] shrink-0 rounded-[14px]" />
                <div className="flex-1 space-y-2 pt-0.5">
                  <Skeleton className="h-5 w-3/5" />
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 w-4/5" />
                  <Skeleton className="h-6 w-16 rounded-[7px]" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
