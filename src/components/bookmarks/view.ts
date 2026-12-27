import { LayoutGrid, List, StretchHorizontal } from "lucide-react";

import { useStoredChoice } from "@/hooks/use-stored-choice";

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
  cards: "columns-1 gap-3 md:columns-2 lg:columns-3",
  list: "divide-y divide-border rounded-[18px] border border-border bg-card",
  tiles: "grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5",
};

export function useBookmarkView() {
  return useStoredChoice<BookmarkView>("bookmarks-view", BOOKMARK_VIEWS, "cards");
}
