"use client";

import { useEffect, useState } from "react";
import { useOptimisticTagIds } from "@/hooks/use-entity-tags";
import { AlignLeft, Star, Tag as TagIcon } from "lucide-react";

import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { LinkedFrom } from "@/components/links/LinkedFrom";
import { RefField } from "@/components/links/RefField";
import { SelectedTagPills } from "@/components/tags/SelectedTagPills";
import { TagSelector } from "@/components/tags/TagSelector";
import { useDebouncedSave } from "@/hooks/use-debounced-save";
import {
  bookmarkHost,
  setTags,
  toggleFavorite,
  updateBookmark,
} from "@/lib/bookmarks/bookmarks";
import { reconcileEntityRefs } from "@/lib/links/links";
import { starred } from "@/lib/shared/flourish";
import { cn } from "@/lib/shared/utils";

import { AddedDate, BookmarkLink, BookmarkMeta } from "./BookmarkLink";
import { ACTION_BTN, BookmarkMenu, BookmarkPicture, ReadButton, useRefetch, type BookmarkItemProps } from "./BookmarkParts";

/**
 * A bookmark in a short row: its picture, or the site's icon, then the title, where
 * it goes and the actions. A note and tags take a line only when there are any; the
 * menu starts a note. Title/note are locally controlled and saved debounced (plus
 * on blur); external (synced) changes reconcile only while unfocused so they
 * never yank the caret mid-edit.
 */
export function BookmarkCard({ bookmark, loading = false, tagIds = [], image = null, words, showLinks = true }: BookmarkItemProps & { showLinks?: boolean }) {
  const [title, setTitle] = useState(bookmark.title);
  const [note, setNote] = useState(bookmark.note);
  const [addingNote, setAddingNote] = useState(false);
  const { focusedRef, schedule, flush } = useDebouncedSave();

  const host = bookmarkHost(bookmark);
  const { busy, refetch } = useRefetch(bookmark, loading);
  const [selectedTagIds, setSelectedTagIds] = useOptimisticTagIds(tagIds);

  // Reconcile remote changes only when the user isn't editing this card.
  useEffect(() => {
    if (focusedRef.current) return;
    setTitle(bookmark.title);
    setNote(bookmark.note);
  }, [bookmark.title, bookmark.note, focusedRef]);

  const persist = (nextTitle: string, nextNote: string) => {
    void updateBookmark(bookmark.id, { title: nextTitle, note: nextNote });
    void reconcileEntityRefs(bookmark.id, [nextNote]);
  };

  const scheduleSave = (nextTitle: string, nextNote: string) => schedule(() => persist(nextTitle, nextNote));
  const flushSave = () => flush(() => persist(title, note));

  return (
    <article className="relative flex gap-3 rounded-[18px] border border-border bg-card p-3 transition-colors focus-within:border-foreground/25">
      <BookmarkLink
        bookmark={bookmark}
        words={words}
        data-app="bookmarks"
        aria-label={`${words ? "Read" : "Open"} ${title || host}`}
        className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-[12px] bg-app/15 text-app outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <BookmarkPicture bookmark={bookmark} image={image} busy={busy} iconClassName="size-7" />
      </BookmarkLink>

      <div className="min-w-0 flex-1">
        {/* A textarea so a long title wraps; `field-sizing` keeps it as tall as its
            text, up to two lines until it is being edited. */}
        <textarea
          value={title}
          title={title}
          rows={1}
          aria-label="Bookmark title"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          onFocus={() => {
            focusedRef.current = true;
          }}
          onChange={(e) => {
            const next = e.target.value.replace(/\s*\n\s*/g, " ");
            setTitle(next);
            scheduleSave(next, note);
          }}
          onBlur={(e) => {
            e.currentTarget.scrollTop = 0;
            flushSave();
          }}
          placeholder="Title"
          className="block field-sizing-content max-h-[2.5em] w-full resize-none overflow-hidden bg-transparent font-heading text-base leading-tight font-bold text-foreground outline-none placeholder:text-muted-foreground focus:max-h-none"
        />

        {note || addingNote ? (
          <RefField
            value={note}
            autoFocus={addingNote}
            excludeId={bookmark.id}
            ariaLabel="Bookmark note"
            placeholder="Add a note…"
            onFocus={() => {
              focusedRef.current = true;
            }}
            onChange={(v) => {
              setNote(v);
              scheduleSave(title, v);
            }}
            onBlur={() => {
              setAddingNote(false);
              flushSave();
            }}
            className="mt-1 block max-h-[3em] w-full overflow-hidden bg-transparent font-serif text-sm leading-[1.45] text-muted-foreground focus-within:max-h-none focus-within:text-foreground"
          />
        ) : null}

        <div className="mt-2 flex items-center gap-3 empty:hidden">
          <SelectedTagPills tagIds={selectedTagIds} />
          <AddedDate bookmark={bookmark} className="ml-auto text-muted-foreground" />
        </div>

        <div data-app="bookmarks" className="mt-0.5 -mb-1 flex items-center max-sm:-mb-2">
          <a
            href={bookmark.url}
            target="_blank"
            rel="noopener noreferrer"
            className="relative mr-auto min-w-0 flex-1 rounded text-[13px] text-muted-foreground outline-none transition-colors hover:text-app focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BookmarkMeta bookmark={bookmark} words={words} />
          </a>
          <div className="flex shrink-0 max-sm:-mr-2">
            <ReadButton bookmark={bookmark} />
            <TagSelector
              selectedTagIds={selectedTagIds}
              onSelectedTagIdsChange={(ids) => {
                setSelectedTagIds(ids);
                void setTags(bookmark.id, ids);
              }}
              showSelectedTags={false}
              triggerContent={<TagIcon className="size-4" aria-hidden />}
              triggerProps={{ "aria-label": "Tags", title: "Tags" }}
              triggerClassName={cn(ACTION_BTN, "text-muted-foreground hover:text-foreground")}
            />
            <button
              type="button"
              onClick={(event) => {
                starred(event.currentTarget, !bookmark.favorite);
                void toggleFavorite(bookmark.id);
              }}
              aria-label={bookmark.favorite ? "Unstar bookmark" : "Star bookmark"}
              aria-pressed={bookmark.favorite}
              className={cn(ACTION_BTN, bookmark.favorite ? "text-amber-500" : "text-muted-foreground hover:text-amber-500")}
            >
              <Star className={cn("size-4", bookmark.favorite && "fill-current")} />
            </button>
            <BookmarkMenu bookmark={bookmark} image={image} words={words} busy={busy} onRefetch={() => void refetch()}>
              {note ? null : (
                <DropdownMenuItem onClick={() => setAddingNote(true)}>
                  <AlignLeft aria-hidden />
                  Add a note
                </DropdownMenuItem>
              )}
            </BookmarkMenu>
          </div>
        </div>

        {showLinks ? <LinkedFrom targetId={bookmark.id} className="mt-1.5" /> : null}
      </div>
    </article>
  );
}
