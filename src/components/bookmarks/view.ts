import { ArrowDownAZ, CircleCheck, Clock, LayoutGrid, List, Star, StretchHorizontal } from "lucide-react";

import { PACKED_COLUMNS } from "@/components/motion/LeavingItems";
import { useStoredChoice } from "@/hooks/use-stored-choice";
import { BOOKMARK_SORT_OPTIONS, type BookmarkSort } from "@/lib/bookmarks/sort";
import { cn } from "@/lib/shared/utils";

/**
 * - `cards`: editable cards with notes and tags.
 * - `list`: one line each, for scanning many.
 * - `tiles`: small pictures, two across on a phone.
 */
export const BOOKMARK_VIEWS = [
  { value: "cards", label: "Cards", icon: StretchHorizontal },
  { value: "list", label: "List", icon: List },
  { value: "tiles", label: "Tiles", icon: LayoutGrid },
] as const;

type BookmarkView = (typeof BOOKMARK_VIEWS)[number]["value"];

/** How each view lays its items out; the loading screen uses the same. */
export const BOOKMARK_VIEW_CLASS: Record<BookmarkView, string> = {
  cards: cn(PACKED_COLUMNS, "gap-x-3"),
  list: "divide-y divide-border rounded-[18px] border border-border bg-card",
  tiles: "grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5",
};

export function useBookmarkView() {
  return useStoredChoice<BookmarkView>("bookmarks-view", BOOKMARK_VIEWS, "cards");
}

export const BOOKMARK_SORT_ICONS = { added: Clock, name: ArrowDownAZ, unread: CircleCheck, starred: Star };

type StoredSort = BookmarkSort | `${BookmarkSort}-reversed`;
const STORED_SORTS = BOOKMARK_SORT_OPTIONS.flatMap(({ value }): { value: StoredSort }[] => [{ value }, { value: `${value}-reversed` }]);

/** The list's order, remembered on this device like its view. */
export function useBookmarkSort() {
  const [stored, setStored] = useStoredChoice<StoredSort>("bookmarks-sort", STORED_SORTS, "added");
  const [sort, reversed] = stored.split("-") as [BookmarkSort, string?];
  return { sort, reversed: reversed !== undefined, setSort: (next: BookmarkSort, turned: boolean) => setStored(turned ? `${next}-reversed` : next) };
}
