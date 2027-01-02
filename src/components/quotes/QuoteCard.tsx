"use client";

import { useEffect, useState } from "react";
import { Bookmark, Ellipsis, Link2, Star, Trash2 } from "lucide-react";

import { EventLogNow } from "@/components/events/EventLogNow";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { dispatchOpenEntity } from "@/components/links/EntityRefNode";
import { LinkedFrom } from "@/components/links/LinkedFrom";
import { RefField } from "@/components/links/RefField";
import { quoteTextClass } from "@/components/quotes/look";
import { ShareItem } from "@/components/shell/ShareItem";
import { LinkButton, LinkPanel } from "@/components/tasks/TaskLink";
import { useCachedQuery } from "@/hooks/use-cached-query";
import { useDebouncedSave } from "@/hooks/use-debounced-save";
import { linkQuote, toggleFavorite, updateQuote, type Quote } from "@/lib/quotes/quotes";
import { bookmarkHost, parseBookmarkContent } from "@/lib/bookmarks/bookmarks";
import { useTrashAction } from "@/hooks/use-trash-action";
import { quoteAsText } from "@/lib/shared/share-out";
import { starred } from "@/lib/shared/flourish";
import { cn } from "@/lib/shared/utils";

const ACTION =
  "grid size-9 shrink-0 place-items-center rounded-full outline-none transition-colors hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring max-sm:size-11";

/**
 * The surfaces a quote can have: the app's own red, twice as likely as a plain card
 * or a warm paper.
 * `app` picks the accent in `globals.css`.
 */
const SURFACES = [
  { app: "quotes", className: "border-transparent bg-app-tint" },
  { app: "quotes", className: "border-border bg-card" },
  { app: "quotes", className: "border-transparent bg-app-tint" },
  { app: "notes", className: "border-transparent bg-app-tint" },
] as const;

/**
 * A quote set as a small poster, its surface and type size its own.
 * It is edited in place: the words, which take inline `[[ ]]` links, then who said
 * them with the actions beside. Text/author are locally controlled and saved debounced (plus on blur); external (synced) changes
 * reconcile only while unfocused so they never yank the caret mid-edit.
 */
export function QuoteCard({ quote }: { quote: Quote }) {
  const [text, setText] = useState(quote.text);
  const [author, setAuthor] = useState(quote.author);
  const [link, setLink] = useState(quote.link);
  const [linkOpen, setLinkOpen] = useState(false);
  // From the id, so a quote keeps its look as others come and go around it.
  let sum = 0;
  for (const char of quote.id) sum = (sum * 31 + char.charCodeAt(0)) >>> 0;
  const surface = SURFACES[sum % SURFACES.length];
  const { focusedRef, schedule, flush } = useDebouncedSave();
  const trash = useTrashAction();

  // Reconcile remote changes only when the user isn't editing this card.
  useEffect(() => {
    if (focusedRef.current) return;
    setText(quote.text);
    setAuthor(quote.author);
    setLink(quote.link);
  }, [quote.text, quote.author, quote.link, focusedRef]);

  const persist = (nextText: string, nextAuthor: string, nextLink: string) => {
    void updateQuote(quote.id, { text: nextText, author: nextAuthor, link: nextLink });
    void linkQuote(quote.id, nextText, quote.bookmarkId);
  };

  const scheduleSave = (nextText: string, nextAuthor: string, nextLink = link) =>
    schedule(() => persist(nextText, nextAuthor, nextLink));
  const flushSave = () => flush(() => persist(text, author, link));

  return (
    <article
      data-app={surface.app}
      className={cn("relative overflow-hidden rounded-[22px] border pt-5 pr-2 pb-2 pl-5", surface.className)}
    >
      <span aria-hidden className="pointer-events-none absolute -top-4 right-3 font-heading text-[150px] leading-none text-app opacity-20 select-none">
        &ldquo;
      </span>

      <RefField
        value={text}
        excludeId={quote.id}
        ariaLabel="Quote text"
        placeholder="Write a quote…"
        onFocus={() => {
          focusedRef.current = true;
        }}
        onChange={(v) => {
          setText(v);
          scheduleSave(v, author);
        }}
        onBlur={flushSave}
        className={cn("relative block w-full bg-transparent pr-3 text-foreground", quoteTextClass(text))}
      />

      <div className="relative mt-3 flex items-center">
        <input
          value={author}
          onFocus={() => {
            focusedRef.current = true;
          }}
          onChange={(e) => {
            setAuthor(e.target.value);
            scheduleSave(text, e.target.value);
          }}
          onBlur={flushSave}
          placeholder="Author or source"
          aria-label="Author or source"
          className="h-9 min-w-0 flex-1 truncate bg-transparent font-serif text-[15px] text-foreground/80 italic outline-none placeholder:text-foreground/55 max-sm:h-11 max-sm:text-base"
        />
        {link || linkOpen ? <LinkButton link={link} open={linkOpen} controls={`${quote.id}-link`} onToggle={() => setLinkOpen(!linkOpen)} /> : null}
        <EventLogNow subjectId={quote.id} subjectKind="quote" variant="icon" />
        <button
          type="button"
          onClick={(event) => {
            starred(event.currentTarget, !quote.favorite);
            void toggleFavorite(quote.id);
          }}
          aria-label={quote.favorite ? "Unstar quote" : "Star quote"}
          aria-pressed={quote.favorite}
          className={cn(ACTION, quote.favorite ? "text-amber-600 dark:text-amber-400" : "text-foreground/65 hover:text-foreground")}
        >
          <Star className={cn("size-[18px]", quote.favorite && "fill-current")} />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger aria-label="More actions" className={cn(ACTION, "text-foreground/65 hover:text-foreground")}>
            <Ellipsis className="size-[18px]" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            {link ? null : (
              <DropdownMenuItem onClick={() => setLinkOpen(true)}>
                <Link2 aria-hidden />
                Add a link
              </DropdownMenuItem>
            )}
            <ShareItem getText={() => quoteAsText({ text, author, link })} />
            <DropdownMenuItem variant="destructive" onClick={() => trash("quote", quote.id, quote.text)}>
              <Trash2 aria-hidden />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {quote.bookmarkId ? <FromBookmark id={quote.bookmarkId} /> : null}
      <LinkedFrom targetId={quote.id} className="relative mt-1 pr-3 pb-2" />

      <div className="relative -mr-2 -mb-2 -ml-5">
        <LinkPanel
          id={`${quote.id}-link`}
          link={link}
          open={linkOpen}
          onClose={() => setLinkOpen(false)}
          onLinkChange={(value) => {
            setLink(value);
            scheduleSave(text, author, value);
          }}
          className="border-foreground/10 px-5"
        />
      </div>
    </article>
  );
}

/** The bookmark a quote was taken from, by its name now. Nothing once it is deleted. */
function FromBookmark({ id }: { id: string }) {
  const { data } = useCachedQuery<{ content: string | null }>("SELECT content FROM blocks WHERE id = ? AND type = 'bookmark' AND deleted_at IS NULL", [id]);
  if (!data[0]) return null;
  const bookmark = parseBookmarkContent(data[0].content);
  return (
    <button
      type="button"
      onClick={() => dispatchOpenEntity("bookmark", id)}
      className="relative mb-2 flex max-w-full items-center gap-1.5 rounded pr-3 text-[13px] text-foreground/70 outline-none transition-colors after:absolute after:-inset-y-3 after:inset-x-0 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:after:hidden"
    >
      <Bookmark className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">From {bookmark.title || bookmarkHost(bookmark)}</span>
    </button>
  );
}
