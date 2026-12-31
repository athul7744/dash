"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, Check, ExternalLink, Loader2, Quote } from "lucide-react";

import { AppHeader } from "@/components/AppHeader";
import { ArticleBody } from "@/components/bookmarks/ArticleBody";
import { siteAndLength } from "@/components/bookmarks/BookmarkLink";
import { EmptyState } from "@/components/shell/EmptyState";
import { ArticleBones, TextBones } from "@/components/skeletons/BookmarkBones";
import { SelectedTagPills } from "@/components/tags/SelectedTagPills";
import { useToast } from "@/components/toast/ToastProvider";
import { Button, buttonVariants } from "@/components/ui/button";
import { useArticle } from "@/hooks/use-article";
import { toBookmark } from "@/hooks/use-bookmarks";
import { useCachedQuery } from "@/hooks/use-cached-query";
import { useEntityTags } from "@/hooks/use-entity-tags";
import type { SystemPageBlockRow } from "@/hooks/use-system-page-blocks";
import { bookmarkHost, markRead, type Bookmark } from "@/lib/bookmarks/bookmarks";
import { stripRefs } from "@/lib/links/tokens";
import { createQuote, deleteQuote } from "@/lib/quotes/quotes";
import { getApp } from "@/lib/shared/apps";

const bookmarksApp = getApp("bookmarks");
/** A tap on "Save as quote" can clear the selection just before the button hears of it. */
const SELECTION_GRACE_MS = 250;

/** Back to where it was opened from: the list, sorting, or a search. */
function useBack() {
  const router = useRouter();
  return () => (window.history.length > 1 ? router.back() : router.push("/bookmarks"));
}

export function ReaderSurface() {
  // From the path, not the route's params: one prerendered page serves every id.
  const id = decodeURIComponent(usePathname().split("/")[2] ?? "");
  const back = useBack();
  const { data, isLoading } = useCachedQuery<SystemPageBlockRow>("SELECT id, content, sort_rank FROM blocks WHERE id = ? AND type = 'bookmark' AND deleted_at IS NULL", [id]);
  return (
    <>
      <AppHeader app={bookmarksApp} back={back} />
      <div className="mx-auto max-w-2xl px-[var(--app-gutter-x)] pt-5 pb-[calc(var(--mobile-bottom-fab-clearance)+1rem)] sm:pt-8 sm:pb-20">
        <button
          type="button"
          onClick={back}
          className="mb-5 inline-flex items-center gap-1.5 rounded text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-sm:hidden"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Back
        </button>
        {data[0] ? <Reader key={id} bookmark={toBookmark(data[0])} onDone={back} /> : isLoading ? <ArticleBones /> : <EmptyState>This bookmark is not here any more.</EmptyState>}
      </div>
    </>
  );
}

function Reader({ bookmark, onDone }: { bookmark: Bookmark; onDone: () => void }) {
  const { article, status, retry } = useArticle(bookmark);
  const tagIds = useEntityTags([bookmark.id]).get(bookmark.id) ?? [];
  const text = useRef<HTMLDivElement>(null);
  const site = (
    <a href={bookmark.url} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline" })}>
      Open site
      <ExternalLink aria-hidden />
    </a>
  );

  return (
    <article data-app="bookmarks">
      <h1 className="font-heading text-[30px] leading-[1.15] font-bold tracking-tight text-balance break-words sm:text-[40px]">{bookmark.title || bookmarkHost(bookmark)}</h1>
      <p className="mt-3 text-[15px] text-muted-foreground">
        {siteAndLength(bookmark, article?.words)}
        {article?.byline ? `, by ${article.byline.replace(/^by\s+/i, "")}` : null}
      </p>
      <SelectedTagPills tagIds={tagIds} linked className="mt-2.5" />
      {bookmark.note ? <p className="mt-3 font-serif text-base whitespace-pre-line text-muted-foreground italic">{stripRefs(bookmark.note)}</p> : null}
      <div className="mt-4 mb-7 border-b border-border pb-5">{site}</div>

      {status === "ready" && article ? (
        <>
          <div ref={text}><ArticleBody article={article} /></div>
          <SaveSelection within={text} author={article.byline || bookmarkHost(bookmark)} bookmark={bookmark} />
          <div className="mt-10 flex justify-center border-t border-border pt-7">
            <Button
              size="lg"
              variant={bookmark.unread ? "default" : "outline"}
              onClick={() => {
                if (bookmark.unread) void markRead(bookmark.id, true);
                onDone();
              }}
            >
              <Check aria-hidden />
              {bookmark.unread ? "Mark as read" : "Done"}
            </Button>
          </div>
        </>
      ) : status === "loading" ? (
        <div role="status">
          <p className="skeleton-late mb-5 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Getting the text
          </p>
          <TextBones />
        </div>
      ) : (
        <EmptyState action={<Button variant="outline" onClick={retry}>Try again</Button>}>
          {status === "none" ? "Dash found no article on this page." : "The page didn’t answer. You may be offline, or it may be gone."}
        </EmptyState>
      )}
    </article>
  );
}

/** Keeps the selected words as a quote, with who wrote them, and linked to this bookmark. */
function SaveSelection({ within, author, bookmark }: { within: React.RefObject<HTMLDivElement | null>; author: string; bookmark: Bookmark }) {
  const { toast } = useToast();
  const [selected, setSelected] = useState("");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const read = () => {
      const selection = document.getSelection();
      const inside = selection && !selection.isCollapsed && within.current?.contains(selection.getRangeAt(0).commonAncestorContainer);
      const words = inside ? selection.toString().trim() : "";
      clearTimeout(timer);
      if (words) setSelected(words);
      else timer = setTimeout(() => setSelected(""), SELECTION_GRACE_MS);
    };
    document.addEventListener("selectionchange", read);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", read);
    };
  }, [within]);

  const save = async () => {
    setSelected("");
    document.getSelection()?.removeAllRanges();
    const id = await createQuote({ text: selected, author, link: bookmark.url, bookmarkId: bookmark.id });
    toast({ message: "Quote saved", kind: "done", actionLabel: "Undo", onAction: () => void deleteQuote(id) });
  };

  if (!selected) return null;
  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-[var(--main-button-bottom)] z-40 flex justify-center sm:bottom-8">
      <Button size="lg" onPointerDown={(event) => event.preventDefault()} onClick={() => void save()} className="pointer-events-auto shadow-lg">
        <Quote aria-hidden />
        Save as quote
      </Button>
    </div>
  );
}
