import type { ComponentProps } from "react";
import Link from "next/link";

import type { Bookmark } from "@/lib/bookmarks/bookmarks";
import { bookmarkHost } from "@/lib/bookmarks/bookmarks";
import { readingMinutes } from "@/lib/bookmarks/article";

/** Opens a bookmark: its saved text in Dash when there is any, else the site in a new tab. */
export function BookmarkLink({ bookmark, words, ...props }: { bookmark: Bookmark; words?: number } & Omit<ComponentProps<"a">, "href" | "target" | "rel">) {
  if (words) return <Link href={`/read/${bookmark.id}`} {...props} />;
  return <a href={bookmark.url} target="_blank" rel="noopener noreferrer" {...props} />;
}

/** How long a bookmark's saved text takes to read, and the site: on a narrow card the site is what gets cut. */
export const siteAndLength = (bookmark: Bookmark, words?: number) => (words ? `${readingMinutes(words)} min, ${bookmarkHost(bookmark)}` : bookmarkHost(bookmark));
