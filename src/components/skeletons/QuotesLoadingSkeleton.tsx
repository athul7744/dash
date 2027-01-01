"use client";

import { AppHeader, PhoneTitleRow } from "@/components/AppHeader";
import { QUOTES_DRIFT, QUOTES_HERO_HEIGHT } from "@/components/quotes/hero";
import { PACKED_COLUMNS } from "@/components/motion/LeavingItems";
import { HeroPanel } from "@/components/shell/HeroPanel";
import { Skeleton, SkeletonWave } from "@/components/ui/skeleton";
import { getApp } from "@/lib/shared/apps";
import { cn } from "@/lib/shared/utils";

const quotesApp = getApp("quotes");

function QuoteCardBone({ lines = 2 }: { lines?: number }) {
  return (
    <div className="mb-3.5 rounded-[22px] border border-border bg-card px-5 pt-6 pb-5 sm:mb-[18px]">
      <div className="space-y-3">
        {Array.from({ length: lines }).map((_, i) => (
          <Skeleton key={i} className={i === lines - 1 ? "h-5 w-4/5" : "h-5 w-full"} />
        ))}
      </div>
      <Skeleton className="mt-6 h-4 w-28" />
    </div>
  );
}

/**
 * Full-page quotes skeleton: the hero panel in its own colour, then the list.
 * Shared by the route `loading.tsx` (navigation fallback) and the cold-start boot
 * skeleton so both look identical.
 */
export function QuotesLoadingSkeleton() {
  return (
    <>
      <AppHeader
        app={quotesApp}
        mainAction={{ label: "New quote", onClick: () => {}, disabled: true }}
        phoneTitle="none"
      />
      <div className="pb-[var(--mobile-bottom-fab-clearance)] sm:pb-15">
        <HeroPanel app="quotes" drift={QUOTES_DRIFT} titleRow={<PhoneTitleRow app={quotesApp} />}>
          <div className={QUOTES_HERO_HEIGHT} />
        </HeroPanel>

        <div className="mx-auto max-w-7xl px-[var(--app-gutter-x)] pt-6 sm:pt-7.5">
          <div className="mb-3 flex h-[21px] items-center">
            <Skeleton className="h-4 w-28" />
          </div>

          <SkeletonWave className={cn(PACKED_COLUMNS, "gap-x-[18px]")}>
            <QuoteCardBone lines={3} />
            <QuoteCardBone lines={3} />
            <QuoteCardBone lines={3} />
            <QuoteCardBone lines={2} />
            <QuoteCardBone lines={4} />
            <QuoteCardBone lines={3} />
          </SkeletonWave>
        </div>
      </div>
    </>
  );
}
