"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Shuffle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useQuotes } from "@/hooks/use-quotes";
import { pickDailyQuote } from "@/lib/quotes/daily";
import { stripRefs } from "@/lib/links/tokens";
import { getLinkHost, normalizeUrl } from "@/lib/tasks/tasks";
import { move } from "@/lib/shared/flourish";
import { cn } from "@/lib/shared/utils";

import { QuoteBones } from "./DashBones";
import { DASH_LINK, DashSection } from "./DashSection";

/** The attribution line: "— Author · source.com", each part optional. The source
 * host links out to where the quote came from. */
function Attribution({ author, link, className }: { author: string; link: string; className: string }) {
  const host = getLinkHost(link)?.replace(/^www\./, "");
  if (!author && !host) return null;
  return (
    <figcaption className={className}>
      {author ? <>&mdash; {author}</> : null}
      {host ? (
        <>
          {author ? <span className="text-muted-foreground/50"> · </span> : null}
          <a
            href={normalizeUrl(link)}
            target="_blank"
            rel="noopener noreferrer"
            className="not-italic underline-offset-2 transition-colors hover:text-foreground hover:underline"
          >
            {host}
          </a>
        </>
      ) : null}
    </figcaption>
  );
}

/**
 * "Quote of the day" — a deterministic, favorites-weighted daily pick from the
 * quotes collection. "Show another" reveals a different quote transiently
 * (resets on reload). Renders nothing when there
 * are no quotes, so it's invisible until the user has some.
 *
 * Two looks:
 * - "card"  (default) — a full-colour section on Dash.
 * - "hero"  — what fills the `HeroPanel` atop the app's own page.
 */
export function DashboardQuote({ variant = "card" }: { variant?: "card" | "hero" }) {
  const { quotes, isLoading } = useQuotes();
  const [overrideId, setOverrideId] = useState<string | null>(null);

  const daily = useMemo(() => pickDailyQuote(quotes, new Date()), [quotes]);
  const current = quotes.find((q) => q.id === overrideId) ?? daily;

  if (isLoading && variant === "card") return <QuoteBones />;
  if (isLoading || !current) return null;

  const showAnother = (button: Element) => {
    if (quotes.length < 2) return;
    const others = quotes.filter((q) => q.id !== current.id);
    move(button.querySelector("svg"), "tumble");
    setOverrideId(others[Math.floor(Math.random() * others.length)].id);
  };

  if (variant === "hero") {
    return (
      <section id="quote-of-the-day" className="scroll-mt-20 px-1.5 pt-3.5 pb-7.5 text-center sm:px-12 sm:py-10">
        <span
          aria-hidden
          className="block h-[92px] font-serif text-[200px] leading-none text-app select-none sm:absolute sm:top-4.5 sm:left-7 sm:h-[150px] sm:text-[300px] sm:opacity-35"
        >
          &ldquo;
        </span>
        <h2 className="mb-4 font-heading text-lg leading-tight font-bold text-app">Quote of the day</h2>
        <figure key={current.id} className={cn(overrideId && "animate-fade-slide-in")}>
          {/* A line reads large; a paragraph at that size would push the list off the screen. */}
          <blockquote
            className={cn(
              "mx-auto max-w-[760px] font-serif text-balance whitespace-pre-line text-foreground",
              current.text.length <= 110 ? "text-[32px] leading-[1.3] sm:text-[44px] sm:leading-[1.25]"
                : current.text.length <= 260 ? "text-2xl leading-[1.4] sm:text-[32px] sm:leading-[1.35]"
                  : "text-lg leading-[1.5] sm:text-[22px]",
            )}
          >
            {stripRefs(current.text)}
          </blockquote>
          <Attribution author={current.author} link={current.link} className="mt-3.5 text-base text-foreground/75 italic" />
        </figure>
        {quotes.length > 1 ? (
          <Button variant="outline" onClick={(event) => showAnother(event.currentTarget)} className="mt-4.5 border-app/50 bg-transparent text-[15px] sm:mt-5 sm:h-[42px] sm:px-5 dark:border-app/50 dark:bg-transparent">
            <Shuffle aria-hidden />
            Show another
          </Button>
        ) : null}
      </section>
    );
  }

  return (
    <DashSection
      app="quotes"
      id="quote-of-the-day"
      label="Quote of the day"
      decoration={
        <span className="absolute top-2.5 right-3.5 h-[100px] font-serif text-[170px] leading-none text-app opacity-[0.28]">&ldquo;</span>
      }
    >
      <figure key={current.id} className={cn(overrideId && "animate-fade-slide-in")}>
        <blockquote className="mt-4 mb-2.5 whitespace-pre-line sm:pr-20 font-serif text-[27px] leading-[1.35] text-balance text-foreground">
          {stripRefs(current.text)}
        </blockquote>
        <Attribution author={current.author} link={current.link} className="text-[15px] text-foreground/75 italic" />
      </figure>

      <div className="mt-2 flex items-center gap-[22px]">
        {quotes.length > 1 ? (
          <button type="button" onClick={(event) => showAnother(event.currentTarget)} className={DASH_LINK}>
            <Shuffle aria-hidden />
            Show another
          </button>
        ) : null}
        <Link href="/quotes" className={DASH_LINK}>
          All quotes
          <ArrowRight aria-hidden />
        </Link>
      </div>
    </DashSection>
  );
}
