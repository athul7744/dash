"use client";

import { AppHeader, PhoneTitleRow } from "@/components/AppHeader";
import { BOOKMARKS_DRIFT, BOOKMARKS_HERO_HEIGHT } from "@/components/bookmarks/hero";
import { BOOKMARK_VIEW_CLASS, useBookmarkView } from "@/components/bookmarks/view";
import { HeroPanel } from "@/components/shell/HeroPanel";
import { Skeleton, SkeletonWave } from "@/components/ui/skeleton";
import { getApp } from "@/lib/shared/apps";

const bookmarksApp = getApp("bookmarks");

function BookmarkCardBone({ note }: { note?: boolean }) {
  return (
    <div className="mb-3 flex break-inside-avoid gap-3 rounded-[18px] border border-border bg-card p-3">
      <Skeleton className="size-16 shrink-0 rounded-[12px]" />
      <div className="min-w-0 flex-1">
        <Skeleton className="mt-0.5 h-4 w-4/5" />
        {note ? <Skeleton className="mt-2.5 h-3.5 w-11/12" /> : null}
        <Skeleton className="mt-4 h-3.5 w-24 max-sm:mb-9" />
      </div>
    </div>
  );
}

function BookmarkLineBone() {
  return (
    <div className="flex h-12 items-center gap-3 px-3">
      <Skeleton className="size-7 shrink-0 rounded-lg" />
      <Skeleton className="h-4 w-1/2" />
    </div>
  );
}

function BookmarkTileBone() {
  return (
    <div className="overflow-hidden rounded-[18px] border border-border bg-card">
      <Skeleton className="aspect-[16/9] rounded-none" />
      <Skeleton className="mx-3 mt-3 h-4 w-3/4" />
      <Skeleton className="mx-3 mt-6 mb-4 h-3.5 w-1/3" />
    </div>
  );
}

/**
 * Full-page bookmarks skeleton: the hero panel in its own colour, then the list.
 * Shared by the route `loading.tsx` (navigation fallback) and the cold-start boot
 * skeleton so both look identical.
 */
export function BookmarksLoadingSkeleton() {
  const [view] = useBookmarkView();
  return (
    <>
      <AppHeader
        app={bookmarksApp}
        mainAction={{ label: "New bookmark", onClick: () => {}, disabled: true }}
        phoneTitle="none"
      />
      <div className="pb-[var(--mobile-bottom-fab-clearance)] sm:pb-15">
        <HeroPanel app="bookmarks" drift={BOOKMARKS_DRIFT} titleRow={<PhoneTitleRow app={bookmarksApp} />}>
          <div className={BOOKMARKS_HERO_HEIGHT} />
        </HeroPanel>

        <div className="mx-auto max-w-7xl px-[var(--app-gutter-x)] pt-[18px] sm:pt-7.5">
          <div className="mx-auto mb-[22px] flex items-center gap-2.5 sm:mb-7.5 sm:max-w-xl">
            <Skeleton className="h-12 flex-1 rounded-full" />
            <Skeleton className="h-12 w-12 rounded-full sm:w-[92px]" />
          </div>

          <div className="mb-3 flex h-10 items-center justify-between sm:h-9">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-full w-[142px] rounded-full sm:w-64" />
          </div>

          <SkeletonWave className={BOOKMARK_VIEW_CLASS[view]}>
            {Array.from({ length: view === "cards" ? 6 : 10 }, (_, i) =>
              view === "list" ? <BookmarkLineBone key={i} /> : view === "tiles" ? <BookmarkTileBone key={i} /> : <BookmarkCardBone key={i} note={i % 2 === 0} />,
            )}
          </SkeletonWave>
        </div>
      </div>
    </>
  );
}
