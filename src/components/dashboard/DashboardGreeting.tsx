"use client";

import Link from "next/link";

import { cn } from "@/lib/shared/utils";
import { localDateKey } from "@/lib/tracker/day-keys";

/** Longer than this and the display size would run into the ring. */
const SHORT_GREETING = 15;

/**
 * What sits inside the ring: the date, the greeting, and a quiet line under it.
 *
 * The date opens today: Dash is where a day starts, so it may as well be the way
 * in.
 */
export function DashboardGreeting({ greeting, subline, date }: { greeting: string; subline: string; date: string }) {
  return (
    <>
      <Link
        href={`/day/${localDateKey(new Date())}`}
        title="Open today"
        className="relative rounded-md font-serif text-[15px] leading-[1.3] text-muted-foreground outline-none transition-colors after:absolute after:-inset-x-2 after:-inset-y-3 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        {date}
      </Link>
      <h1
        className={cn(
          "my-2 max-w-[190px] font-heading font-bold tracking-[-0.03em] text-balance text-foreground",
          greeting.length > SHORT_GREETING ? "text-[32px]" : "text-[39px]",
          "leading-[1.02]",
        )}
      >
        {greeting}
        {/[?!.]$/.test(greeting) ? null : <span className="text-app">.</span>}
      </h1>
      <p className="max-w-[170px] font-serif text-base leading-[1.3] text-balance text-muted-foreground italic">{subline}</p>
    </>
  );
}
