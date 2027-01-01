/// <reference types="vitest/globals" />

/** The bookmarks' orders, on real SQLite. */
import { BOOKMARK_SORT_OPTIONS, buildBookmarkOrderBy, type BookmarkSort } from "@/lib/bookmarks/sort";
import { openTestDatabase } from "../tags/sqlite.helpers";

const sqlite = openTestDatabase();
const add = (id: string, content: object) => sqlite.insert("blocks", { id, type: "bookmark", content: JSON.stringify(content) });
add("new", { title: "banjo", url: "https://z.example", addedAt: "2026-12-30T10:00:00.000Z", unread: false, favorite: true });
add("old", { title: "Apples", url: "https://y.example", addedAt: "2015-05-10T10:00:00.000Z", unread: true, favorite: false });
// No title reads as its address; one with no `unread` counts as unread.
add("mid", { title: "", url: "https://knots.example", addedAt: "2020-01-01T10:00:00.000Z" });
add("undated", { title: "Zebra", url: "https://x.example", addedAt: "", unread: false });

const order = (sort: BookmarkSort, reversed = false) => sqlite.all<{ id: string }>(`SELECT id FROM blocks ORDER BY ${buildBookmarkOrderBy(sort, reversed)}`).map(({ id }) => id);

it.each<[BookmarkSort, boolean, string[]]>([
  ["added", false, ["new", "mid", "old", "undated"]],
  ["added", true, ["old", "mid", "new", "undated"]],
  ["name", false, ["old", "new", "mid", "undated"]],
  ["name", true, ["undated", "mid", "new", "old"]],
  ["unread", false, ["mid", "old", "new", "undated"]],
  ["unread", true, ["new", "undated", "mid", "old"]],
  ["starred", false, ["new", "mid", "old", "undated"]],
  ["starred", true, ["mid", "old", "undated", "new"]],
])("by %s, turned around: %s", (sort, reversed, wanted) => {
  expect(order(sort, reversed)).toEqual(wanted);
});

it("has an order for every choice in the menu, each its own", () => {
  expect(new Set(BOOKMARK_SORT_OPTIONS.map(({ value }) => buildBookmarkOrderBy(value, false))).size).toBe(BOOKMARK_SORT_OPTIONS.length);
});
