import type { SortOption } from "@/lib/shared/sort";

export type BookmarkSort = "added" | "name" | "unread" | "starred";

export const BOOKMARK_SORT_OPTIONS: ReadonlyArray<SortOption<BookmarkSort>> = [
  { value: "added", label: "Date added", short: "Added", natural: "Newest first", reversed: "Oldest first", descending: true },
  { value: "name", label: "Name", short: "Name", natural: "A to Z", reversed: "Z to A" },
  { value: "unread", label: "Read or unread", short: "Read", natural: "Unread first", reversed: "Read first", descending: true },
  { value: "starred", label: "Starred", short: "Starred", natural: "Starred first", reversed: "Starred last", descending: true },
];

const ADDED = "json_extract(content, '$.addedAt')";

/** Ends in the id, so a list loaded in parts never repeats or skips one. What has no date comes last, either way round. */
export function buildBookmarkOrderBy(sort: BookmarkSort, reversed: boolean): string {
  const [up, down] = reversed ? ["DESC", "ASC"] : ["ASC", "DESC"];
  const byDate = (way: string) => `COALESCE(${ADDED}, '') = '', ${ADDED} ${way}, id`;
  switch (sort) {
    case "name":
      return `COALESCE(NULLIF(TRIM(json_extract(content, '$.title')), ''), json_extract(content, '$.url')) COLLATE NOCASE ${up}, id`;
    case "unread":
      return `COALESCE(json_extract(content, '$.unread'), 1) ${down}, ${byDate("DESC")}`;
    case "starred":
      return `COALESCE(json_extract(content, '$.favorite'), 0) ${down}, ${byDate("DESC")}`;
    default:
      return byDate(down);
  }
}
