import type { ComponentProps } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { Download } from "lucide-react";

import type { Bookmark } from "@/lib/bookmarks/bookmarks";
import { bookmarkHost } from "@/lib/bookmarks/bookmarks";
import { readingMinutes } from "@/lib/bookmarks/article";
import { cn } from "@/lib/shared/utils";

/** Opens a bookmark: its saved text in Dash when there is any, else the site in a new tab. */
export function BookmarkLink({ bookmark, words, ...props }: { bookmark: Bookmark; words?: number } & Omit<ComponentProps<"a">, "href" | "target" | "rel">) {
  if (words) return <Link href={`/read/${bookmark.id}`} {...props} />;
  return <a href={bookmark.url} target="_blank" rel="noopener noreferrer" {...props} />;
}

/** How long a bookmark's saved text takes to read, and the site: on a narrow card the site is what gets cut. */
export const siteAndLength = (bookmark: Bookmark, words?: number) => (words ? `${readingMinutes(words)} min, ${bookmarkHost(bookmark)}` : bookmarkHost(bookmark));

/** The day a bookmark was added, which for an imported one is the day it was first kept. Null for one that has no date. */
export const addedOn = ({ addedAt }: Bookmark) => (Number.isNaN(Date.parse(addedAt)) ? null : new Date(addedAt));

/** That day, with its year set back a little. */
export function AddedDate({ bookmark, className }: { bookmark: Bookmark; className?: string }) {
  const date = addedOn(bookmark);
  return date ? (
    <time dateTime={date.toISOString()} title={`Added ${format(date, "d MMMM yyyy")}`} className={cn("shrink-0 text-[13px] leading-none font-medium whitespace-nowrap tabular-nums", className)}>
      {format(date, "d MMM")} <span className="font-normal opacity-75">{format(date, "yyyy")}</span>
    </time>
  ) : null;
}

/** Marks a bookmark whose text is saved, so it opens in Dash, offline too. */
export const SavedOffline = () => <Download className="size-3.5 shrink-0 text-app" role="img" aria-label="Saved offline" />;

/** The line beside a card's buttons: whether its text is saved, how long that takes to read, and the site. */
export function BookmarkMeta({ bookmark, words }: { bookmark: Bookmark; words?: number }) {
  return (
    <span className="flex items-center gap-1.5">
      {words ? <SavedOffline /> : null}
      <span className="truncate">{siteAndLength(bookmark, words)}</span>
    </span>
  );
}
