import Link from "next/link";
import { Flag } from "lucide-react";

import { EntityList } from "@/components/links/EntityRow";
import type { PastDay } from "@/hooks/use-on-this-day";
import { moodHex } from "@/lib/tracker/moods";

/** One row for each earlier year that has something on this date. A row opens that day. */
export function OnThisDay({ days }: { days: readonly PastDay[] }) {
  return (
    <EntityList>
      {days.map(({ dateKey, year, journal, mood, highlights }) => (
        <li key={dateKey}>
          <Link
            href={`/day/${dateKey}`}
            className="block space-y-1.5 px-4 py-3.5 outline-none transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <span className="flex items-center justify-between gap-3">
              <span className="font-heading text-[17px] leading-tight font-bold tabular-nums">{year}</span>
              {mood ? (
                <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                  <span className="size-2.5 rounded-full" style={{ backgroundColor: moodHex(mood) }} aria-hidden />
                  {mood.label}
                </span>
              ) : null}
            </span>
            {highlights.map((highlight) => (
              <span key={highlight.id} data-app="year" className="flex items-center gap-2 text-base leading-snug font-semibold">
                <Flag className="size-4 shrink-0 text-app" aria-hidden />
                <span className="min-w-0 truncate">{highlight.title}</span>
              </span>
            ))}
            {journal ? <span className="line-clamp-3 font-serif text-base leading-snug text-foreground/80">{journal}</span> : null}
          </Link>
        </li>
      ))}
    </EntityList>
  );
}
