"use client";

import Link from "next/link";

import { DuePill, YearBars } from "@/components/events/EventFacts";
import { EventLogNow } from "@/components/events/EventLogNow";
import { EntityTile } from "@/components/shell/EntityTile";
import { type ThingAggregate } from "@/hooks/use-events";
import { statsFromAggregate } from "@/lib/events/events";
import { describeGap, dueStatus } from "@/lib/events/recall";
import { getApp } from "@/lib/shared/apps";
import type { RefKind } from "@/lib/links/tokens";
import { formatRelativeTime } from "@/lib/shared/utils";

/**
 * A compact, read-only card for a non-event subject (a note/bookmark/task/quote
 * you've logged occurrences against). Mirrors `EventCard` minus the schedule,
 * under the tile of the app it came from. The whole card opens the shared detail
 * route (`/events/[id]`), which renders the subject view. Stats come from the
 * page-level aggregate.
 */
export function SubjectCard({
  subjectId,
  subjectKind,
  label,
  aggregate,
  months,
  placeSuggestions = [],
}: {
  subjectId: string;
  subjectKind: RefKind;
  label: string;
  aggregate?: ThingAggregate;
  months?: readonly number[];
  placeSuggestions?: string[];
}) {
  const now = new Date();
  const stats = statsFromAggregate(aggregate, null, now);
  const gap = stats.expectedGapDays != null ? describeGap(stats.expectedGapDays) : null;
  const due = dueStatus(stats.overdue, null, now);
  const app = getApp(`${subjectKind}s`);
  const name = label || "Untitled";

  return (
    <article className="relative rounded-[18px] border border-border bg-card py-4 pr-3 pl-4 transition-colors hover:border-foreground/25">
      <Link
        href={`/events/${subjectId}`}
        aria-label={`Open ${name}`}
        className="absolute inset-0 z-0 rounded-[18px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />

      <div className="pointer-events-none relative z-10">
        <div className="flex items-center gap-3">
          <EntityTile app={app.id} icon={app.icon} size={38} className="rounded-[11px]" />
          <div className="min-w-0 flex-1">
            <h3 className="line-clamp-2 font-heading text-[19px] leading-tight font-bold break-words">{name}</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {stats.lastAt ? `Last ${formatRelativeTime(new Date(stats.lastAt))}` : "Never logged"}
            </p>
          </div>
          <span className="pointer-events-auto">
            <EventLogNow variant="tint" label={`Log ${name}`} subjectId={subjectId} subjectKind={subjectKind} placeSuggestions={placeSuggestions} inCard />
          </span>
        </div>

        {months ? <YearBars months={months} className="mt-3.5 mr-1" /> : null}

        <div className="mt-1.5 flex min-h-11 items-center gap-2 text-sm text-muted-foreground sm:mt-2 sm:min-h-8">
          <span className="min-w-0 flex-1">
            {subjectKind.charAt(0).toUpperCase() + subjectKind.slice(1)}, {gap ? `about every ${gap.n} ${gap.unit}, ` : ""}
           {" "}
            <span className="whitespace-nowrap">
              {stats.count} {stats.count === 1 ? "time" : "times"}
            </span>
          </span>
          {due ? <DuePill due={due} className="mr-1" /> : null}
        </div>
      </div>
    </article>
  );
}
