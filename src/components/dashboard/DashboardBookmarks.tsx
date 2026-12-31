"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, ExternalLink, Shuffle } from "lucide-react";

import { BookmarkLink } from "@/components/bookmarks/BookmarkLink";
import { Favicon } from "@/components/tasks/Favicon";
import { dispatchOpenEntity } from "@/components/links/EntityRefNode";
import { Button, buttonVariants } from "@/components/ui/button";
import { useArticleWords } from "@/hooks/use-article";
import { useBookmarks } from "@/hooks/use-bookmarks";
import { pickDailyBookmark } from "@/lib/bookmarks/daily";
import { stripRefs } from "@/lib/links/tokens";
import { getLinkHost } from "@/lib/tasks/tasks";
import { cn, formatRelativeTime } from "@/lib/shared/utils";
import { move } from "@/lib/shared/flourish";

import { RevisitBones } from "./DashBones";
import { DASH_LINK, DashSection } from "./DashSection";

/**
 * "Revisit" — a deterministic, unread-biased daily pick from the bookmarks
 * collection. "Show another" reveals a different one transiently (resets on
 * reload). Renders nothing when there are no
 * bookmarks, so it's invisible until the user has some.
 *
 * Two looks:
 * - "card"  (default) — a full-colour section on Dash.
 * - "hero"  — what fills the `HeroPanel` atop the app's own page.
 */
export function DashboardBookmarks({ variant = "card" }: { variant?: "card" | "hero" }) {
  const { bookmarks, isLoading } = useBookmarks();
  const [overrideId, setOverrideId] = useState<string | null>(null);

  const daily = useMemo(() => pickDailyBookmark(bookmarks, new Date()), [bookmarks]);
  const current = bookmarks.find((b) => b.id === overrideId) ?? daily;

  const words = useArticleWords(variant === "hero" && current ? [current.id] : []).get(current?.id ?? "");

  if (isLoading && variant === "card") return <RevisitBones />;
  if (isLoading || !current) return null;

  const host = getLinkHost(current.url) ?? current.url;

  const showAnother = (button: Element) => {
    if (bookmarks.length < 2) return;
    const others = bookmarks.filter((b) => b.id !== current.id);
    move(button.querySelector("svg"), "round");
    setOverrideId(others[Math.floor(Math.random() * others.length)].id);
  };

  const saved = current.addedAt ? formatRelativeTime(new Date(current.addedAt)) : null;

  if (variant === "hero") {
    return (
      <section id="revisit-bookmark" className="scroll-mt-20 px-1.5 pt-3 pb-6.5 text-center sm:px-12 sm:py-10">
        <h2 className="mb-3.5 font-heading text-lg leading-tight font-bold text-app">Revisit</h2>
        <BookmarkLink
          key={current.id}
          bookmark={current}
          words={words}
          className={cn("mx-auto line-clamp-4 max-w-[760px] rounded-lg font-serif text-[28px] leading-[1.25] text-balance text-foreground decoration-1 underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring sm:text-[40px]", overrideId && "animate-fade-slide-in")}
        >
          {current.title}
        </BookmarkLink>
        <p className="mt-2.5 flex items-center justify-center gap-2 text-sm text-foreground/75">
          <Favicon url={current.url} className="size-4 shrink-0" />
          <span className="truncate">{saved ? `${host}, saved ${saved}` : host}</span>
        </p>
        {current.note ? (
          <p className="mx-auto mt-3 line-clamp-4 max-w-xl font-serif text-base whitespace-pre-line text-foreground/75 italic">{stripRefs(current.note)}</p>
        ) : null}
        <div className="mt-4 flex justify-center gap-2.5 sm:mt-5">
          <BookmarkLink bookmark={current} words={words} className={cn(buttonVariants(), "px-5 font-heading text-[15px] font-bold sm:h-[42px]")}>
            {words ? "Read" : "Open"}
            {words ? <BookOpen aria-hidden /> : <ExternalLink aria-hidden />}
          </BookmarkLink>
          {bookmarks.length > 1 ? (
            <Button
              variant="outline"
              onClick={(event) => showAnother(event.currentTarget)}
              className="border-app/50 bg-transparent px-[18px] text-[15px] sm:h-[42px] dark:border-app/50 dark:bg-transparent"
            >
              <Shuffle aria-hidden />
              Another
            </Button>
          ) : null}
        </div>
      </section>
    );
  }

  return (
    <DashSection app="bookmarks" id="revisit-bookmark" label="Revisit">
      <button
        type="button"
        key={current.id}
        onClick={() => dispatchOpenEntity("bookmark", current.id)}
        className={cn("mt-4 flex w-full items-center gap-3.5 rounded-[15px] text-left outline-none focus-visible:ring-2 focus-visible:ring-ring", overrideId && "animate-fade-slide-in")}
      >
        <span className="grid size-[52px] shrink-0 place-items-center rounded-[15px] bg-app/20 text-app">
          <Favicon url={current.url} className="size-7" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 font-heading text-xl leading-tight font-bold text-foreground">{current.title}</span>
          <span className="mt-0.5 block truncate text-sm text-foreground/75">{saved ? `${host}, saved ${saved}` : host}</span>
        </span>
      </button>

      <div className="mt-2 flex items-center gap-[22px]">
        {bookmarks.length > 1 ? (
          <button type="button" onClick={(event) => showAnother(event.currentTarget)} className={DASH_LINK}>
            <Shuffle aria-hidden />
            Show another
          </button>
        ) : null}
        <Link href="/bookmarks" className={DASH_LINK}>
          All bookmarks
          <ArrowRight aria-hidden />
        </Link>
      </div>
    </DashSection>
  );
}
