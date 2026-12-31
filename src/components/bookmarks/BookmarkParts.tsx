"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BookDown, BookOpen, CheckCircle2, Circle, Copy, Ellipsis, ImageOff, Loader2, RefreshCw, Timer, Trash2 } from "lucide-react";

import { EventComposeDialog } from "@/components/events/EventLogNow";
import { Favicon } from "@/components/tasks/Favicon";
import { ShareItem } from "@/components/shell/ShareItem";
import { useToast } from "@/components/toast/ToastProvider";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAttachmentUrl } from "@/hooks/use-attachment-url";
import type { EntityImageRow } from "@/hooks/use-entity-image";
import { useTrashAction } from "@/hooks/use-trash-action";
import { saveArticle } from "@/lib/bookmarks/article";
import { markRead, type Bookmark } from "@/lib/bookmarks/bookmarks";
import { refreshBookmarkTitle } from "@/lib/bookmarks/fetch-metadata";
import { bookmarkAsText } from "@/lib/shared/share-out";
import { ticked } from "@/lib/shared/flourish";
import { cn } from "@/lib/shared/utils";
import { deleteEntityAttachments } from "@/lib/storage/attachments";

/** What every view of a bookmark is given; the page batches the last two. */
export interface BookmarkItemProps {
  bookmark: Bookmark;
  /** True while the page's metadata fetch for a freshly-added bookmark is in flight. */
  loading?: boolean;
  /** Tag ids from entity_tags; membership's source of truth. */
  tagIds?: string[];
  /** Preview image row from `attachments`, if it has one. */
  image?: EntityImageRow | null;
  /** How many words of its page are saved. With none, it opens the site. */
  words?: number;
}

export const ACTION_BTN =
  "grid size-8 shrink-0 place-items-center rounded-full outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring max-sm:size-11";

/** Fetches a bookmark's title and picture again; `busy` covers the page's own first fetch too. */
export function useRefetch(bookmark: Bookmark, loading: boolean) {
  const [refetching, setRefetching] = useState(false);
  const busy = loading || refetching;
  const refetch = async () => {
    if (busy) return;
    setRefetching(true);
    try {
      await refreshBookmarkTitle(bookmark.id, bookmark.url);
    } finally {
      setRefetching(false);
    }
  };
  return { busy, refetch };
}

/** The picture, or the site's icon when there is none. The caller gives the box its size. */
export function BookmarkPicture({ bookmark, image, busy, iconClassName }: { bookmark: Bookmark; image: EntityImageRow | null; busy: boolean; iconClassName: string }) {
  const url = useAttachmentUrl(image);
  if (busy) return <Loader2 className="size-5 animate-spin" role="status" aria-label="Fetching details" />;
  // eslint-disable-next-line @next/next/no-img-element
  if (url) return <img src={url} alt="" loading="lazy" className="size-full object-cover" />;
  return <Favicon url={bookmark.url} className={iconClassName} />;
}

export function ReadButton({ bookmark }: { bookmark: Bookmark }) {
  const label = bookmark.unread ? "Mark as read" : "Mark as unread";
  return (
    <button
      type="button"
      onClick={(event) => {
        ticked(event.currentTarget.firstElementChild, bookmark.unread);
        void markRead(bookmark.id, bookmark.unread);
      }}
      aria-label={label}
      aria-pressed={bookmark.unread}
      title={label}
      className={cn(ACTION_BTN, bookmark.unread ? "text-app" : "text-muted-foreground hover:text-foreground")}
    >
      {bookmark.unread ? <Circle className="size-3 fill-current" aria-hidden /> : <CheckCircle2 className="size-4" aria-hidden />}
    </button>
  );
}

/** The ⋯ menu. `children` are the view's own items, first. */
export function BookmarkMenu({ bookmark, image, words, busy, onRefetch, children }: { bookmark: Bookmark; image: EntityImageRow | null; words?: number; busy: boolean; onRefetch: () => void; children?: ReactNode }) {
  const [logging, setLogging] = useState(false);
  const router = useRouter();
  const { toast } = useToast();
  const trash = useTrashAction();

  const saveOffline = async () => {
    const found = await saveArticle(bookmark.id, bookmark.url).catch(() => null);
    if (found) toast({ message: "Article saved", kind: "done", actionLabel: "Read", onAction: () => router.push(`/read/${bookmark.id}`) });
    else toast({ message: found === null ? "The page didn’t answer" : "Dash found no article on this page", kind: "failed" });
  };

  const copyUrl = async () => {
    try {
      await navigator.clipboard?.writeText(bookmark.url);
      toast({ message: "Link copied" });
    } catch {
      toast({ message: "Couldn't copy the link", kind: "failed" });
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label="More actions" className={cn(ACTION_BTN, "text-muted-foreground hover:text-foreground")}>
          <Ellipsis className="size-4" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onClick={() => router.push(`/read/${bookmark.id}`)}>
            <BookOpen aria-hidden />
            Read in Dash
          </DropdownMenuItem>
          {words ? null : (
            <DropdownMenuItem onClick={() => void saveOffline()}>
              <BookDown aria-hidden />
              Save offline
            </DropdownMenuItem>
          )}
          {children}
          <DropdownMenuItem onClick={() => void copyUrl()}>
            <Copy aria-hidden />
            Copy link
          </DropdownMenuItem>
          <ShareItem title={bookmark.title} getText={() => bookmarkAsText(bookmark)} />
          <DropdownMenuItem onClick={() => setLogging(true)}>
            <Timer aria-hidden />
            Log an event
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onRefetch} disabled={busy}>
            <RefreshCw aria-hidden />
            Refetch details
          </DropdownMenuItem>
          {image ? (
            <DropdownMenuItem onClick={() => void deleteEntityAttachments(bookmark.id)}>
              <ImageOff aria-hidden />
              Remove picture
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => trash("bookmark", bookmark.id, bookmark.title)}>
            <Trash2 aria-hidden />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <EventComposeDialog subjectId={bookmark.id} subjectKind="bookmark" open={logging} onOpenChange={setLogging} />
    </>
  );
}
