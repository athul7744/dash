"use client";

import { useState } from "react";
import { History, Star } from "lucide-react";
import { AnimatePresence } from "motion/react";

import { FadeIn } from "@/components/motion/FadeIn";
import { NotesOverviewSkeleton, OverviewSkeleton } from "@/components/notes/NotesPageSkeleton";
import { EmptyState } from "@/components/shell/EmptyState";
import { Button } from "@/components/ui/button";
import { useNotesOverviewView } from "@/hooks/use-notes-overview-view";
import { filterByTag } from "@/lib/notes/tag-directory";

import type { NormalizedNotePage, TagDirectoryEntry } from "./types";
import { ViewSwitch } from "./ViewSwitch";
import { FavoritesList, InfiniteSentinel, RecentList, Section } from "./overview-views";

/** Favorites are capped in the view and revealed this many at a time. */
const FAVORITES_PAGE_SIZE = 10;

/** The list of notes: favorites, then everything else with the newest first, narrowed to one tag if asked. */
export function NotesOverview({
  favoritePages,
  recentPages,
  selectedTag,
  isInFolder = false,
  isLoading,
  recentHasMore,
  onLoadMoreRecent,
  onSelectPage,
  onToggleFavorite,
}: {
  favoritePages: NormalizedNotePage[];
  recentPages: NormalizedNotePage[];
  /** Its `pages` are the ones in the open folder. */
  selectedTag: TagDirectoryEntry | null;
  isInFolder?: boolean;
  isLoading: boolean;
  recentHasMore: boolean;
  onLoadMoreRecent: () => void;
  onSelectPage: (pageId: string) => void;
  onToggleFavorite: (page: NormalizedNotePage) => void;
}) {
  const { view } = useNotesOverviewView();
  const [favoritesShown, setFavoritesShown] = useState(FAVORITES_PAGE_SIZE);
  const [collapsed, setCollapsed] = useState({ favorites: false, recent: false });

  const favorites = filterByTag(favoritePages, selectedTag?.id ?? null);
  const recent = filterByTag(recentPages, selectedTag?.id ?? null);
  const visibleFavorites = favorites.slice(0, favoritesShown);
  const hiddenFavorites = favorites.length - visibleFavorites.length;

  // The tag knows how many pages it has, so its list stops loading once they are
  // all here instead of reading on to the end of the vault.
  const expected = selectedTag ? selectedTag.pages.length - favorites.length : null;
  const hasMore = recentHasMore && (expected === null || recent.length < expected);
  // Every tag offered is on some page, so with none of them here yet they are
  // still to be read, whether or not a read is under way this moment.
  const isAwaitingTagged = expected !== null && recent.length === 0 && expected > 0;

  const toggleCollapsed = (key: "favorites" | "recent") => setCollapsed((current) => ({ ...current, [key]: !current[key] }));
  // The screen has its own entrance, so the cards make one only for a change of layout.
  const [layoutShown, setLayoutShown] = useState({ view, changed: false });
  if (layoutShown.view !== view) setLayoutShown({ view, changed: true });
  const animate = layoutShown.changed;
  const listProps = { view, onSelectPage, onToggleFavorite, animate };

  if (!isLoading && favorites.length === 0 && recent.length === 0 && !hasMore && !isAwaitingTagged) {
    return <EmptyState>{isInFolder ? "No notes here." : "No notes yet. Search for a title to create the first one."}</EmptyState>;
  }

  // Neither group is drawn before both are read: cards placed under a stand-in for
  // Favorites would jump up when there turn out to be none, or down for a long list.
  if (isLoading) {
    return (
      <div className="skeleton-late">
        <NotesOverviewSkeleton />
      </div>
    );
  }

  // The layouts belong to both groups, so they sit on whichever comes first.
  const hasFavorites = favorites.length > 0;

  return (
    <div className="space-y-7">
      {/* A group with nothing in it has nothing to say, so it isn't there. */}
      {hasFavorites ? (
        <Section
          icon={Star}
          iconClass="text-app"
          label="Favorites"
          count={favorites.length}
          collapsed={collapsed.favorites}
          onToggleCollapse={() => toggleCollapsed("favorites")}
          accessory={<ViewSwitch />}
        >
          <AnimatePresence mode="wait" initial={animate}>
            <FadeIn key={view}>
              <FavoritesList {...listProps} pages={visibleFavorites} />
            </FadeIn>
          </AnimatePresence>
          {hiddenFavorites > 0 ? (
            <div className="mt-4 flex justify-center">
              <Button variant="outline" onClick={() => setFavoritesShown((shown) => shown + FAVORITES_PAGE_SIZE)}>
                Show {Math.min(FAVORITES_PAGE_SIZE, hiddenFavorites)} more
              </Button>
            </div>
          ) : null}
        </Section>
      ) : null}

      {recent.length > 0 || hasMore || isAwaitingTagged ? (
        <Section
          icon={History}
          label="Recently opened"
          // Until the last page is in, the number would only be how many have loaded.
          count={expected ?? (hasMore ? 0 : recent.length)}
          collapsed={collapsed.recent}
          onToggleCollapse={() => toggleCollapsed("recent")}
          accessory={hasFavorites ? undefined : <ViewSwitch />}
        >
          {recent.length === 0 ? (
            <OverviewSkeleton view={view} section="recent" />
          ) : (
            <AnimatePresence mode="wait" initial={animate}>
              <FadeIn key={view}>
                <RecentList {...listProps} pages={recent} />
              </FadeIn>
            </AnimatePresence>
          )}
          <InfiniteSentinel enabled={hasMore && !collapsed.recent} onVisible={onLoadMoreRecent} />
        </Section>
      ) : null}
    </div>
  );
}
