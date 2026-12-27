"use client";

import { useEffect, useState } from "react";
import { Ellipsis, Link2, Star, Trash2 } from "lucide-react";

import { EventLogNow } from "@/components/events/EventLogNow";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { LinkedFrom } from "@/components/links/LinkedFrom";
import { RefField } from "@/components/links/RefField";
import { TaskLink } from "@/components/tasks/TaskLink";
import { useDebouncedSave } from "@/hooks/use-debounced-save";
import { reconcileEntityRefs } from "@/lib/links/links";
import { stripRefs } from "@/lib/links/tokens";
import { toggleFavorite, updateQuote, type Quote } from "@/lib/quotes/quotes";
import { useTrashAction } from "@/hooks/use-trash-action";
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
  const [addingLink, setAddingLink] = useState(false);
  // From the id, so a quote keeps its look as others come and go around it.
  let sum = 0;
  for (const char of quote.id) sum = (sum * 31 + char.charCodeAt(0)) >>> 0;
  const surface = SURFACES[sum % SURFACES.length];
  const length = stripRefs(text).length;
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
    void reconcileEntityRefs(quote.id, [nextText]);
  };

  const scheduleSave = (nextText: string, nextAuthor: string, nextLink = link) =>
    schedule(() => persist(nextText, nextAuthor, nextLink));
  const flushSave = () => flush(() => persist(text, author, link));

  return (
    <article
      data-app={surface.app}
      className={cn("relative overflow-hidden rounded-[22px] border pt-5 pr-2 pb-2 pl-5 transition-shadow focus-within:ring-1 focus-within:ring-app/50", surface.className)}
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
        className={cn(
          "relative block w-full bg-transparent pr-3 text-foreground",
          // A short line is set large and a long passage small, so each fills its card.
          length <= 70 ? "font-heading text-[29px] leading-[1.18] font-bold tracking-tight"
            : length <= 160 ? "font-serif text-[22px] leading-[1.38]"
              : "font-serif text-[17px] leading-[1.55]",
        )}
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
        {link || addingLink ? (
          <TaskLink
            link={link}
            iconOnly
            defaultOpen={addingLink}
            onClose={() => setAddingLink(false)}
            onLinkChange={(value) => {
              setLink(value);
              scheduleSave(text, author, value);
            }}
          />
        ) : null}
        <EventLogNow subjectId={quote.id} subjectKind="quote" variant="icon" inCard />
        <button
          type="button"
          onClick={() => void toggleFavorite(quote.id)}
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
              <DropdownMenuItem onClick={() => setAddingLink(true)}>
                <Link2 aria-hidden />
                Add a link
              </DropdownMenuItem>
            )}
            <DropdownMenuItem variant="destructive" onClick={() => trash("quote", quote.id, quote.text)}>
              <Trash2 aria-hidden />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <LinkedFrom targetId={quote.id} className="relative mt-1 pr-3 pb-2" />
    </article>
  );
}
