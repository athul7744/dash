"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { Bookmark as KeepIcon, Check, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";

import { AppHeader } from "@/components/AppHeader";
import { AddedDate, BookmarkLink, siteAndLength } from "@/components/bookmarks/BookmarkLink";
import { BookmarkPicture } from "@/components/bookmarks/BookmarkParts";
import { BackLink } from "@/components/shell/BackLink";
import { EmptyState } from "@/components/shell/EmptyState";
import { SelectedTagPills } from "@/components/tags/SelectedTagPills";
import { TagFilterButton } from "@/components/tags/TagFilterButton";
import { Favicon } from "@/components/tasks/Favicon";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useArticle } from "@/hooks/use-article";
import { useBookmarks } from "@/hooks/use-bookmarks";
import { useEntityImages, type EntityImageRow } from "@/hooks/use-entity-image";
import { useEntityTagsState } from "@/hooks/use-entity-tags";
import { useStoredChoice } from "@/hooks/use-stored-choice";
import { useAllTags } from "@/hooks/use-tags";
import { articleText } from "@/lib/bookmarks/article";
import { bookmarkHost, setTags, updateBookmark, type Bookmark } from "@/lib/bookmarks/bookmarks";
import { stripRefs } from "@/lib/links/tokens";
import { getApp } from "@/lib/shared/apps";
import { move } from "@/lib/shared/flourish";
import { haptic } from "@/lib/shared/haptics";
import { DURATION, EASE, SPRING_SOFT } from "@/lib/shared/motion";
import { restoreEntity, softDeleteEntity } from "@/lib/shared/trash";
import { cn } from "@/lib/shared/utils";

const bookmarksApp = getApp("bookmarks");
const ON_OFF = [{ value: "on" }, { value: "off" }] as const;
/** Dragged this far, or flicked this fast, the card goes. */
const COMMIT_PX = 110;
const FLICK_PX_S = 650;
/** Enough of the article to judge it by. */
const PREVIEW_CHARS = 600;

type Choice = "drop" | "read" | "keep";

/**
 * Bookmarks one at a time: drop, keep, or mark read. Those with a tag, or else every
 * unread one. A bookmark kept or marked read doesn't come up again.
 */
export function SortSurface() {
  const { bookmarks, isLoading } = useBookmarks();
  const { tags } = useAllTags();
  const [tagIds, setTagIds] = useState<string[]>([]);
  const tagId = tagIds[0];
  const ids = useMemo(() => bookmarks.map((bookmark) => bookmark.id), [bookmarks]);
  const { tagIds: tagsOf, isLoading: loadingTags } = useEntityTagsState(ids);
  const [untag, setUntag] = useStoredChoice(`bookmarks-sort-untag:${tagId ?? ""}`, ON_OFF, "off");
  /** What was chosen here, newest last, each with how to take it back. */
  const [done, setDone] = useState<{ id: string; undo: () => Promise<unknown> }[]>([]);

  const left = useMemo(() => {
    // Left out at once: the card is off the screen before its row has changed.
    const chosen = new Set(done.map((item) => item.id));
    return bookmarks
      .filter((bookmark) => !chosen.has(bookmark.id) && !bookmark.sortedAt && (tagId ? tagsOf.get(bookmark.id)?.includes(tagId) : bookmark.unread))
      .reverse();
  }, [bookmarks, done, tagId, tagsOf]);
  const [current, next] = left;
  // The next card's picture is ready by the time it shows.
  const images = useEntityImages(useMemo(() => [current?.id, next?.id].filter((id) => id !== undefined), [current?.id, next?.id]));
  const tagName = tags.find((tag) => tag.id === tagId)?.name;

  const choose = (bookmark: Bookmark, choice: Choice) => {
    const { id, unread } = bookmark;
    const had = tagsOf.get(id) ?? [];
    haptic(choice === "drop" ? "undoable" : "tap");
    if (choice === "drop") {
      void softDeleteEntity("bookmark", id);
      setDone((all) => [...all, { id, undo: () => restoreEntity("bookmark", id) }]);
      return;
    }
    const takeOff = tagId !== undefined && untag === "on";
    void updateBookmark(id, { sortedAt: new Date().toISOString(), ...(choice === "read" && { unread: false }) });
    if (takeOff) void setTags(id, had.filter((tag) => tag !== tagId));
    setDone((all) => [...all, { id, undo: () => updateBookmark(id, { sortedAt: undefined, unread, ...(takeOff && { tags: had }) }) }]);
  };

  const undo = async () => {
    const last = done[done.length - 1];
    if (!last) return;
    await last.undo();
    setDone((all) => all.filter((item) => item !== last));
  };

  const ready = !isLoading && !loadingTags;
  return (
    <>
      <AppHeader app={bookmarksApp} back="/bookmarks" />
      <div data-app="bookmarks" className="mx-auto flex max-w-xl flex-col px-[var(--app-gutter-x)] pt-3 pb-[calc(var(--app-bar-top)+1rem)] sm:pt-7 sm:pb-12">
        <BackLink to="/bookmarks" className="mb-2 self-start" />
        <div className="mb-1 flex min-h-11 items-center gap-1">
          <h2 className="mr-auto text-[15px] text-muted-foreground tabular-nums">{ready ? `${left.length} ${tagName ? `in ${tagName}` : "unread"}` : ""}</h2>
          <Button variant="ghost" size="icon" disabled={done.length === 0} aria-label="Undo" title="Undo" onClick={(event) => { move(event.currentTarget.querySelector("svg"), "back"); void undo(); }}>
            <Undo2 aria-hidden />
          </Button>
          <TagFilterButton selectedTagIds={tagIds} onChange={setTagIds} maxSelected={1} summary="tag" tagColor className={cn("h-11 min-w-11 rounded-full px-3 sm:h-9", !tagId && "ring-0")} />
        </div>
        {tagName ? (
          <label className="mb-2 flex min-h-11 items-center justify-between gap-3 text-sm text-muted-foreground">
            Take “{tagName}” off the ones I keep or read
            <Switch checked={untag === "on"} onCheckedChange={(on) => setUntag(on ? "on" : "off")} />
          </label>
        ) : null}

        {!ready ? (
          <Skeleton className="h-[460px] rounded-[18px]" />
        ) : current ? (
          <Deck key={current.id} bookmark={current} image={images.get(current.id) ?? null} tagIds={tagsOf.get(current.id) ?? []} onChoose={(choice) => choose(current, choice)} />
        ) : (
          <EmptyState action={<Link href="/bookmarks" className={buttonVariants({ variant: "outline" })}>All bookmarks</Link>}>
            {done.length > 0 ? "That’s all of them." : tagName ? `Nothing to sort in ${tagName}.` : "Nothing to sort."}
          </EmptyState>
        )}
      </div>
    </>
  );
}

const CHOICES = [
  { choice: "drop", label: "Drop", icon: Trash2, look: "hover:text-red-700 dark:hover:text-red-300" },
  { choice: "read", label: "Read", icon: Check, look: "hover:text-foreground" },
  { choice: "keep", label: "Keep", icon: KeepIcon, look: "hover:text-app" },
] as const;
const KEYS: Partial<Record<string, Choice>> = { ArrowLeft: "drop", ArrowUp: "read", ArrowRight: "keep" };

/** The card, and its three choices below it. */
function Deck({ bookmark, image, tagIds, onChoose }: { bookmark: Bookmark; image: EntityImageRow | null; tagIds: string[]; onChoose: (choice: Choice) => void }) {
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, [-300, 300], [-4, 4]);
  const dropping = useTransform(x, [-COMMIT_PX, -30], [1, 0]);
  const keeping = useTransform(x, [30, COMMIT_PX], [0, 1]);
  const leaving = useRef(false);
  const dragged = useRef(false);

  const leave = (choice: Choice) => {
    if (leaving.current) return;
    leaving.current = true;
    if (reduce) return onChoose(choice);
    const away = { duration: DURATION.base, ease: EASE.exit };
    void (choice === "read" ? animate(y, -window.innerHeight, away) : animate(x, (choice === "keep" ? 1 : -1) * window.innerWidth, away)).then(() => onChoose(choice));
  };

  const leaveRef = useRef(leave);
  useEffect(() => {
    leaveRef.current = leave;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const choice = KEYS[event.key];
      if (!choice || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      // A menu, a dialog or a field has these keys to itself.
      if ((event.target as Element).closest?.("input, textarea, [role=dialog], [role=menu], [role=switch], [contenteditable=true]")) return;
      event.preventDefault();
      leaveRef.current(choice);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      {/* As tall as the longest card, so the buttons stay put while the cards differ. */}
      <div className="flex h-[min(500px,calc(100dvh-19rem))] min-h-[320px] items-center">
        <motion.article
          aria-label={bookmark.title || bookmarkHost(bookmark)}
          drag="x"
          dragMomentum={false}
          onPointerDownCapture={() => { dragged.current = false; }}
          onDragStart={() => { dragged.current = true; }}
          onDragEnd={(_, { offset, velocity }) => {
            const flicked = Math.abs(velocity.x) > FLICK_PX_S && Math.sign(velocity.x) === Math.sign(offset.x);
            if (Math.abs(offset.x) > COMMIT_PX || flicked) leave(offset.x > 0 ? "keep" : "drop");
            // Not `dragSnapToOrigin`: it would pull a card back that is on its way out.
            else void animate(x, 0, SPRING_SOFT);
          }}
          // Letting go of a swipe must not open what is under the finger.
          onClickCapture={(event) => { if (dragged.current) event.preventDefault(); }}
          style={{ x, y, rotate: reduce ? 0 : rotate }}
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: DURATION.base }}
          className="relative flex max-h-full min-h-52 w-full flex-col overflow-hidden rounded-[18px] bg-card select-none"
        >
          <CardFace bookmark={bookmark} image={image} tagIds={tagIds} />
          <motion.span aria-hidden style={{ opacity: keeping }} className="absolute top-4 left-5 rounded-full bg-app px-3 py-1 text-sm font-semibold text-on-app">Keep</motion.span>
          <motion.span aria-hidden style={{ opacity: dropping }} className="absolute top-4 right-5 rounded-full bg-red-700 px-3 py-1 text-sm font-semibold text-white">Drop</motion.span>
        </motion.article>
      </div>
      <div className="mt-3 flex justify-around">
        {CHOICES.map(({ choice, label, icon: Icon, look }) => (
          <button
            key={choice}
            type="button"
            onClick={() => leave(choice)}
            aria-label={choice === "read" ? "Mark as read" : label}
            className={cn("flex h-14 w-20 flex-col items-center justify-center gap-1 rounded-[14px] text-[13px] text-muted-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring", look)}
          >
            <Icon className="size-5" aria-hidden />
            {label}
          </button>
        ))}
      </div>
    </>
  );
}

/** A tap anywhere on it opens the bookmark. */
function CardFace({ bookmark, image, tagIds }: { bookmark: Bookmark; image: EntityImageRow | null; tagIds: string[] }) {
  const { article, status } = useArticle(bookmark);
  const start = article ? articleText(article).slice(0, PREVIEW_CHARS) : "";
  return (
    <>
      {image ? (
        <div className="grid h-40 shrink-0 place-items-center overflow-hidden text-app [&_img]:pointer-events-none">
          <BookmarkPicture bookmark={bookmark} image={image} busy={false} iconClassName="size-10" />
        </div>
      ) : null}
      <div className="flex min-h-0 flex-col px-5 pt-5 pb-5">
        <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <Favicon url={bookmark.url} className="size-4 shrink-0" />
          <span className="truncate">{siteAndLength(bookmark, article?.words)}</span>
          <AddedDate bookmark={bookmark} className="ml-auto" />
        </p>
        <h3 className="mt-2 font-heading text-[22px] leading-tight font-bold break-words">
          <BookmarkLink bookmark={bookmark} words={article?.words} draggable={false} className="line-clamp-3 outline-none after:absolute after:inset-0 after:rounded-[18px] focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">
            {bookmark.title || bookmarkHost(bookmark)}
          </BookmarkLink>
        </h3>
        <SelectedTagPills tagIds={tagIds} linked={false} className="mt-2.5" />
        {bookmark.note ? <p className="mt-2.5 line-clamp-2 font-serif text-sm text-muted-foreground italic">{stripRefs(bookmark.note)}</p> : null}
        <div className={cn("mt-3 min-h-0 overflow-hidden", start && "[mask-image:linear-gradient(to_bottom,black_70%,transparent)]")}>
          {status === "loading" ? (
            <div className="skeleton-late space-y-2.5"><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-11/12" /><Skeleton className="h-4 w-3/4" /></div>
          ) : start ? (
            <p className="font-serif text-[15px] leading-relaxed whitespace-pre-line text-muted-foreground">{start}</p>
          ) : (
            <p className="text-sm text-muted-foreground">{status === "none" ? "No article on this page. Tap to open the site." : "The page didn’t answer. It may be gone."}</p>
          )}
        </div>
      </div>
    </>
  );
}
