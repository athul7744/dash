"use client";

import { useState } from "react";
import { Pencil, Star } from "lucide-react";

import { SelectedTagPills } from "@/components/tags/SelectedTagPills";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { bookmarkHost, toggleFavorite } from "@/lib/bookmarks/bookmarks";
import { cn } from "@/lib/shared/utils";

import { BookmarkCard } from "./BookmarkCard";
import { AddedDate, BookmarkLink, BookmarkMeta, SavedOffline, siteAndLength } from "./BookmarkLink";
import { BookmarkMenu, BookmarkPicture, ReadButton, useRefetch, type BookmarkItemProps } from "./BookmarkParts";

/** Read and ⋯, whose menu adds what the small views leave out: Edit opens the full card. */
function CompactActions({ busy, onRefetch, ...item }: BookmarkItemProps & { busy: boolean; onRefetch: () => void }) {
  const { bookmark, image = null } = item;
  const [editing, setEditing] = useState(false);
  return (
    <div className="flex shrink-0">
      <ReadButton bookmark={bookmark} />
      <BookmarkMenu bookmark={bookmark} image={image} words={item.words} busy={busy} onRefetch={onRefetch}>
        <DropdownMenuItem onClick={() => setEditing(true)}>
          <Pencil aria-hidden />
          Edit
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void toggleFavorite(bookmark.id)}>
          <Star aria-hidden />
          {bookmark.favorite ? "Unstar" : "Star"}
        </DropdownMenuItem>
      </BookmarkMenu>
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit bookmark</DialogTitle>
            <DialogDescription>Press the title to change it. The icons and the menu do the rest.</DialogDescription>
          </DialogHeader>
          <BookmarkCard {...item} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

const starred = <Star className="size-3.5 shrink-0 fill-amber-500 text-amber-500" role="img" aria-label="Starred" />;
const titleClass = (unread: boolean) => cn("text-[15px] leading-snug", unread ? "font-semibold text-foreground" : "text-muted-foreground");

/** A bookmark on one line. */
export function BookmarkLine({ loading = false, ...item }: BookmarkItemProps) {
  const { bookmark, tagIds = [], image = null, words } = item;
  const { busy, refetch } = useRefetch(bookmark, loading);
  const host = bookmarkHost(bookmark);
  return (
    <article data-app="bookmarks" className="flex h-12 items-center gap-2 pr-1.5 pl-3">
      <BookmarkLink
        bookmark={bookmark}
        words={words}
        className="flex h-full min-w-0 flex-1 items-center gap-3 rounded-lg outline-none hover:text-app focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="grid size-7 shrink-0 place-items-center overflow-hidden rounded-lg bg-app/15 text-app">
          <BookmarkPicture bookmark={bookmark} image={image} busy={busy} iconClassName="size-4" />
        </span>
        <span className={cn("truncate", titleClass(bookmark.unread))}>{bookmark.title || host}</span>
        {bookmark.favorite ? starred : null}
        {words ? <SavedOffline /> : null}
        <span className="ml-auto max-w-40 shrink-0 truncate pl-2 text-[13px] text-muted-foreground max-sm:hidden">{siteAndLength(bookmark, words)}</span>
        <AddedDate bookmark={bookmark} className="w-[88px] text-right text-muted-foreground max-sm:hidden" />
      </BookmarkLink>
      <SelectedTagPills tagIds={tagIds} max={2} linked className="shrink-0 flex-nowrap max-md:hidden" />
      <CompactActions {...item} busy={busy} onRefetch={() => void refetch()} />
    </article>
  );
}

/** A bookmark as a small picture over two lines of title. */
export function BookmarkTile({ loading = false, ...item }: BookmarkItemProps) {
  const { bookmark, tagIds = [], image = null, words } = item;
  const { busy, refetch } = useRefetch(bookmark, loading);
  const host = bookmarkHost(bookmark);
  return (
    <article data-app="bookmarks" className="flex h-full flex-col overflow-hidden rounded-[18px] border border-border bg-card">
      <BookmarkLink
        bookmark={bookmark}
        words={words}
        className="block flex-1 rounded-t-[17px] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="relative grid aspect-[16/9] place-items-center overflow-hidden bg-app/15 text-app">
          <BookmarkPicture bookmark={bookmark} image={image} busy={busy} iconClassName="size-8" />
          <AddedDate bookmark={bookmark} className="absolute bottom-1.5 left-1.5 rounded-full bg-black/65 px-2 py-1 text-xs text-white backdrop-blur-sm" />
        </span>
        <span className="flex items-start gap-1.5 px-3 pt-2.5">
          <span className={cn("line-clamp-2 min-w-0 flex-1 break-words", titleClass(bookmark.unread))}>{bookmark.title || host}</span>
          {bookmark.favorite ? <span className="pt-0.5">{starred}</span> : null}
        </span>
      </BookmarkLink>
      <SelectedTagPills tagIds={tagIds} max={1} linked className="px-3 pt-2" />
      <div className="flex items-center pr-1 pb-0.5 pl-3 sm:pb-1">
        <span className="min-w-0 flex-1 text-[13px] text-muted-foreground"><BookmarkMeta bookmark={bookmark} words={words} /></span>
        <CompactActions {...item} busy={busy} onRefetch={() => void refetch()} />
      </div>
    </article>
  );
}
