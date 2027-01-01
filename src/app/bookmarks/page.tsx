"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { Loader2, Plus, Search, X } from "lucide-react";

import { AppHeader, PhoneTitleRow } from "@/components/AppHeader";
import { NewItemDialog } from "@/components/capture/NewItemDialog";
import { CollectionHeading } from "@/components/CollectionHeading";
import { Button } from "@/components/ui/button";
import { TagFilterButton } from "@/components/tags/TagFilterButton";
import { EmptyState } from "@/components/shell/EmptyState";
import { LoadMoreSentinel } from "@/components/shell/LoadMoreSentinel";
import { LeavingItem, LeavingItems, PACKED_ROWS } from "@/components/motion/LeavingItems";
import { HeroPanel } from "@/components/shell/HeroPanel";
import { BOOKMARKS_DRIFT, BOOKMARKS_HERO_HEIGHT } from "@/components/bookmarks/hero";
import { BookmarkCard } from "@/components/bookmarks/BookmarkCard";
import { BookmarkTools } from "@/components/bookmarks/BookmarkTools";
import { BookmarkLine, BookmarkTile } from "@/components/bookmarks/BookmarkCompact";
import { BOOKMARK_SORT_ICONS, BOOKMARK_VIEW_CLASS, BOOKMARK_VIEWS, useBookmarkSort, useBookmarkView } from "@/components/bookmarks/view";
import { SortMenu } from "@/components/shell/SortMenu";
import { ViewSwitch } from "@/components/shell/ViewSwitch";
import { DashboardBookmarks } from "@/components/dashboard/DashboardBookmarks";
import { BookmarksLoadingSkeleton } from "@/components/skeletons/BookmarksLoadingSkeleton";
import { useBookmarksPage, useBookmarkFacets, useBookmarkSearch } from "@/hooks/use-bookmarks";
import { useArticleWords } from "@/hooks/use-article";
import { useEntityTags } from "@/hooks/use-entity-tags";
import { useEntityImages } from "@/hooks/use-entity-image";
import { useSearchIndexReady } from "@/hooks/use-search-index";
import { useKeptOnBack, usePlaceOnBack } from "@/hooks/use-kept-on-back";
import { useNewItemParam } from "@/hooks/use-new-item-param";
import { createBookmark, looksLikeUrl } from "@/lib/bookmarks/bookmarks";
import { BOOKMARK_SORT_OPTIONS, buildBookmarkOrderBy } from "@/lib/bookmarks/sort";
import { refreshBookmarkTitle } from "@/lib/bookmarks/fetch-metadata";
import { getApp } from "@/lib/shared/apps";
import { cn } from "@/lib/shared/utils";
import { useAllTags } from "@/hooks/use-tags";

const bookmarksApp = getApp("bookmarks");
const PAGE_SIZE = 24;

/** Each view's item, and the wrapper that keeps an off-screen one from costing layout or paint. */
const ITEMS = {
  cards: { Item: BookmarkCard, className: "mb-3 [content-visibility:auto] [contain-intrinsic-size:auto_110px]" },
  list: { Item: BookmarkLine, className: "[content-visibility:auto] [contain-intrinsic-size:auto_48px]" },
  tiles: { Item: BookmarkTile, className: "min-w-0 [content-visibility:auto] [contain-intrinsic-size:auto_190px]" },
};

export default function BookmarksPage() {
  const { tags: allTags } = useAllTags();
  // One field does both: type to search, paste/type a link + Enter to add.
  const [query, setQuery] = useKeptOnBack("bookmarks-search", "");
  const [filterTagIds, setFilterTagIds] = useKeptOnBack<string[]>("bookmarks-tags", []);
  // Ids of freshly-added bookmarks whose metadata fetch is still in flight.
  const [fetchingIds, setFetchingIds] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [view, setView] = useBookmarkView();
  const { sort, reversed, setSort } = useBookmarkSort();
  const { Item, className: itemClass } = ITEMS[view];

  const trimmed = query.trim();
  const urlToAdd = looksLikeUrl(trimmed) ? trimmed : null;

  // A link-in-progress isn't a search term. Defer so we don't re-query per keystroke.
  const searchTerm = useDeferredValue(urlToAdd ? "" : trimmed);

  // Use the ranked FTS index when it's built and there's a term; otherwise the
  // browse path handles it (sort_rank window, or SQL LIKE as the FTS fallback).
  const searchReady = useSearchIndexReady();
  const searching = searchReady && searchTerm.trim().length > 0;

  // Grand total + used tags span ALL bookmarks; the list below is a window.
  const { total: grandTotal, usedTagIds } = useBookmarkFacets();

  const [loadedCount, setLoadedCount] = useKeptOnBack("bookmarks-loaded", PAGE_SIZE);
  // Reset the window whenever the filter changes (adjust-during-render).
  const filterKey = `${filterTagIds.join()}|${searchTerm}|${sort}|${reversed}`;
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey);
  if (prevFilterKey !== filterKey) {
    setPrevFilterKey(filterKey);
    setLoadedCount(PAGE_SIZE);
  }

  const browse = useBookmarksPage({ limit: loadedCount, tagIds: filterTagIds, search: searching ? "" : searchTerm, orderBy: buildBookmarkOrderBy(sort, reversed) });
  const search = useBookmarkSearch(searchTerm, searching);

  // FTS results are ranked + tag-filtered + windowed in JS (bounded set); browse
  // filters tags in SQL. The tag filter for search uses entity_tags (batched).
  const searchTags = useEntityTags(searching && filterTagIds.length > 0 ? search.results.map((b) => b.id) : []);
  const ranked = searching && filterTagIds.length > 0
    ? search.results.filter((b) => (searchTags.get(b.id) ?? []).some((t) => filterTagIds.includes(t)))
    : search.results;
  const matchTotal = searching ? ranked.length : browse.total;
  const bookmarks = searching ? ranked.slice(0, loadedCount) : browse.bookmarks;
  const resultsLoading = searching && search.isLoading;
  // Until the first results land, the heading stays as it was, not at 0.
  const isNarrowed = (filterTagIds.length > 0 || searchTerm !== "") && !resultsLoading;

  const hasMore = bookmarks.length < matchTotal;

  // Tags for the visible cards, batched into one query (entity_tags).
  const bookmarkIds = useMemo(() => bookmarks.map((b) => b.id), [bookmarks]);
  const bookmarkTags = useEntityTags(bookmarkIds);
  const listRef = usePlaceOnBack("bookmarks-place", bookmarkIds);
  // One attachments query for every card on screen, not one per card.
  const bookmarkImages = useEntityImages(bookmarkIds);
  const bookmarkWords = useArticleWords(bookmarkIds);

  const addBookmark = async () => {
    if (!urlToAdd) return;
    setQuery("");
    const id = await createBookmark({ url: urlToAdd });
    setFetchingIds((ids) => [...ids, id]);
    void refreshBookmarkTitle(id, urlToAdd).finally(() =>
      setFetchingIds((ids) => ids.filter((x) => x !== id)),
    );
  };

  const openAdd = () => setAdding(true);

  // Command-palette "New bookmark" (?new=1).
  useNewItemParam(openAdd, !browse.isLoading);

  // Tags that are actually used (across all bookmarks), for a compact filter row.
  const usedTags = useMemo(() => allTags.filter((t) => usedTagIds.has(t.id)), [allTags, usedTagIds]);

  // One field does both jobs, with the tag filter beside it. `withTagFilter` keeps
  // the filter out of the empty state, where there is nothing to filter yet.
  const omniField = (withTagFilter = false) => (
    <div className="mx-auto flex w-full items-center gap-2.5 sm:max-w-xl">
      <div className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-full border border-input bg-field pr-1.5 pl-[18px] transition-colors focus-within:border-ring">
        {urlToAdd ? (
          <Plus className="size-[18px] shrink-0 text-app" aria-hidden />
        ) : (
          <Search className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
        )}
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && urlToAdd) {
              e.preventDefault();
              void addBookmark();
            }
          }}
          placeholder="Search or paste a link…"
          aria-label="Search or paste a link"
          className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
        />
        {urlToAdd ? (
          <Button onClick={() => void addBookmark()} className="h-9 max-sm:h-9">Add</Button>
        ) : query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear"
            className="relative grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors after:absolute after:-inset-1 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>
      {/* Hidden while a link is pasted: the field is then an add action, not a search. */}
      {withTagFilter && usedTags.length > 0 && !urlToAdd ? (
        <TagFilterButton
          selectedTagIds={filterTagIds}
          onChange={setFilterTagIds}
          summary="tag"
          tagColor
          className="h-12 min-w-12 rounded-full px-3.5 sm:h-12 sm:px-4"
        />
      ) : null}
    </div>
  );

  // Show the route skeleton until the first real result lands, so there's no
  // blank gap or empty-state flash between the boot skeleton and content.
  if (browse.isLoading) return <BookmarksLoadingSkeleton />;

  return (
    <>
      <AppHeader
        app={bookmarksApp}
        actions={grandTotal > 0 ? <BookmarkTools placement="desktop" /> : null}
        mainAction={{ label: "New bookmark", onClick: openAdd }}
        phoneTitle={grandTotal === 0 ? "bar" : "none"}
      />

      <div className="skeleton-settle-in pb-[var(--mobile-bottom-fab-clearance)] sm:pb-15">
        {grandTotal === 0 ? (
          <div className="mx-auto max-w-7xl px-[var(--app-gutter-x)] pt-6">
            <EmptyState action={<div className="w-full max-w-sm">{omniField()}</div>}>
              No bookmarks yet. Save links worth returning to, and one comes back on Dash each day.
            </EmptyState>
          </div>
        ) : (
          <>
            <HeroPanel app="bookmarks" drift={BOOKMARKS_DRIFT} titleRow={<PhoneTitleRow app={bookmarksApp} menuItems={<BookmarkTools placement="phone" />} />}>
              <div className={BOOKMARKS_HERO_HEIGHT}>
                <DashboardBookmarks variant="hero" />
              </div>
            </HeroPanel>

            <div className="mx-auto max-w-7xl px-[var(--app-gutter-x)] pt-[18px] sm:pt-7.5">
              <div className="mb-[22px] sm:mb-7.5">{omniField(true)}</div>

              <CollectionHeading
                label={<>{isNarrowed ? "Matching" : "All"}<span className="max-sm:sr-only"> bookmarks</span></>}
                count={isNarrowed ? matchTotal : grandTotal}
                action={
                  <div className="flex shrink-0 items-center gap-2">
                    {/* Search has an order of its own: the best match first. */}
                    {searching ? null : <SortMenu options={BOOKMARK_SORT_OPTIONS} icons={BOOKMARK_SORT_ICONS} sort={sort} reversed={reversed} onChange={setSort} narrow />}
                    <ViewSwitch label="Bookmarks layout" options={BOOKMARK_VIEWS} value={view} onChange={setView} />
                  </div>
                }
                className="mb-3"
              />

              {matchTotal === 0 ? (
                resultsLoading ? (
                  <div className="flex justify-center py-16">
                    <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Searching" />
                  </div>
                ) : (
                  <EmptyState>No bookmarks match.</EmptyState>
                )
              ) : (
                <>
                  <div key={view} ref={listRef} className={cn("relative animate-fade-slide-in", BOOKMARK_VIEW_CLASS[view], view === "cards" && PACKED_ROWS)}>
                    <LeavingItems>
                    {bookmarks.map((bookmark, at) => (
                      <LeavingItem key={bookmark.id} place={bookmark.id} packAt={view === "cards" ? at : undefined} className={itemClass}>
                        <Item
                          bookmark={bookmark}
                          loading={fetchingIds.includes(bookmark.id)}
                          tagIds={bookmarkTags.get(bookmark.id) ?? []}
                          image={bookmarkImages.get(bookmark.id) ?? null}
                          words={bookmarkWords.get(bookmark.id)}
                        />
                      </LeavingItem>
                    ))}
                    </LeavingItems>
                  </div>

                  {hasMore ? (
                    <LoadMoreSentinel loaded={bookmarks.length} busy={resultsLoading} onLoadMore={() => setLoadedCount((n) => n + PAGE_SIZE)} />
                  ) : matchTotal > PAGE_SIZE ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">All {matchTotal} bookmarks loaded</p>
                  ) : null}
                </>
              )}
            </div>
          </>
        )}
      </div>

      <NewItemDialog target="bookmark" open={adding} onOpenChange={setAdding} />
    </>
  );
}
