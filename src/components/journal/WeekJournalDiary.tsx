"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { addDays, format, isAfter, isSameDay, isSameMonth, startOfDay } from "date-fns";
import { NotebookPen } from "lucide-react";

import { DailyJournalEntry } from "@/components/journal/DailyJournalEntry";
import { TagColorMark } from "@/components/tags/TagColorMark";
import { useHighlightsForDays } from "@/hooks/use-highlights";
import { summarizeDayHighlights } from "@/lib/highlights/highlights";
import { useAllTags } from "@/hooks/use-tags";
import { tagColors } from "@/lib/tasks/colors";
import { WidgetHeader } from "@/components/tracker/widgets/shared";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUserId } from "@/hooks/use-current-user-id";
import { useJournalEntryDays, journalDayKey } from "@/hooks/use-journal";
import { useLinkedTargets } from "@/hooks/use-links";
import { systemPageId } from "@/lib/notes/system-pages";
import { nearScreen } from "@/lib/shared/near-screen";
import { cn } from "@/lib/shared/utils";

/**
 * The tracker's week journal: the days that have already happened, each a large
 * date threaded on a line, beside its own inline editor. A yellow dot on the line
 * marks a day with an entry. Future days are hidden (nothing to reflect on yet), and an entirely-future week renders
 * nothing. Every day is its own lazily-created page (see {@link DailyJournalEntry}).
 *
 * A day that is a highlight says so under its date, in the event's tag colours
 * (the same squircle the year views draw), so the week reads at a glance.
 *
 * Memoised: the tracker around it draws again on every painted hour.
 */
export const WeekJournalDiary = memo(function WeekJournalDiary({ weekStart }: { weekStart: Date }) {
  const [today] = useState(() => new Date());
  const todayStart = useMemo(() => startOfDay(today), [today]);

  const days = useMemo(() => {
    const all = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
    return all.filter((d) => !isAfter(startOfDay(d), todayStart)); // only days that have happened
  }, [weekStart, todayStart]);

  // Nothing below the fold is built until it is nearly on screen: on a phone the
  // diary sits under the grid and four widgets, and each entry with text mounts a
  // whole editor. The margin keeps it warm enough that scrolling never waits.
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [nearby, setNearby] = useState(false);
  useEffect(() => {
    const card = cardRef.current;
    if (!card || nearby) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNearby(true);
          observer.disconnect();
        }
      },
      nearScreen(900),
    );
    observer.observe(card);
    return () => observer.disconnect();
  }, [nearby]);

  // An editor takes long enough to build that seven at once hold up the scroll, so
  // each waits for a quiet moment of its own, or half a second if none comes.
  const weekKey = journalDayKey(weekStart);
  const [built, setBuilt] = useState({ weekKey, days: 0 });
  if (built.weekKey !== weekKey) setBuilt({ weekKey, days: 0 });
  useEffect(() => {
    if (!nearby || built.days >= days.length) return;
    const build = () => setBuilt((now) => ({ ...now, days: now.days + 1 }));
    if (typeof requestIdleCallback === "undefined") {
      const timer = setTimeout(build, 50);
      return () => clearTimeout(timer);
    }
    const id = requestIdleCallback(build, { timeout: 500 });
    return () => cancelIdleCallback(id);
  }, [nearby, built, days.length]);

  const activeDays = nearby ? days : [];
  const entryDays = useJournalEntryDays(activeDays);
  const userId = useCurrentUserId();
  const pageIds = useMemo(
    () => (userId ? days.map((d) => systemPageId(userId, "journal", journalDayKey(d))) : []),
    [userId, days],
  );
  const linkedDays = useLinkedTargets(pageIds);
  // The week's waypoints, in the same mark the year views use.
  const dayKeys = useMemo(() => days.map((d) => journalDayKey(d)), [days]);
  const eventsByDay = useHighlightsForDays(dayKeys);
  const { tags: allTags } = useAllTags();

  if (days.length === 0) return null; // an entirely-future week — nothing to journal yet

  const last = days[days.length - 1];
  const rangeLabel = isSameDay(weekStart, last)
    ? format(last, "d MMMM")
    : `${format(weekStart, isSameMonth(weekStart, last) ? "d" : "d MMMM")} to ${format(last, "d MMMM")}`;

  return (
    <div
      ref={cardRef}
      data-app="journal"
      className="journal-surface w-full rounded-[18px] border border-border bg-card px-4 pt-4 pb-1.5"
    >
      <WidgetHeader icon={NotebookPen} title="Journal" subtitle={rangeLabel} className="mb-1 [&_svg]:text-app" />

      {!nearby ? (
        // Sized to the space the real rows take, so scrolling in doesn't shift the
        // page when the diary replaces this.
        <div aria-hidden>
          {days.map((d, i) => (
            <div key={journalDayKey(d)} className={cn("grid grid-cols-[2.5rem_minmax(0,1fr)] gap-7 py-3", i > 0 && "border-t border-border")}>
              <div className="h-11 pt-[18px] font-serif text-[26px] leading-none text-muted-foreground">{format(d, "d")}</div>
              <Skeleton className="my-1.5 h-6 w-full rounded-md" />
            </div>
          ))}
        </div>
      ) : (
      <div className="relative">
        <div aria-hidden className="pointer-events-none absolute top-5 bottom-5 left-[54px] w-px bg-border" />
        {days.map((d, i) => {
          const key = journalDayKey(d);
          const has = entryDays.has(key);
          const dayIsToday = isSameDay(d, today);
          const dayEvents = eventsByDay.get(key);
          const colors = dayEvents ? tagColors(summarizeDayHighlights(dayEvents).tagIds, allTags) : [];
          return (
            <div
              key={key}
              className={cn("relative grid grid-cols-[2.5rem_minmax(0,1fr)] items-start gap-7 py-3", i > 0 && "border-t border-border")}
            >
              {/* The date is the way into that whole day, not just its entry. */}
              <Link
                href={`/day/${key}`}
                title={[
                  `Open ${format(d, "d MMMM yyyy")}`,
                  ...(dayEvents ?? []).map((event) => `Highlight: ${event.title}`),
                ].join(" · ")}
                className={cn(
                  "flex min-h-11 flex-col items-start gap-1 rounded-lg outline-none transition-opacity hover:opacity-70 focus-visible:ring-2 focus-visible:ring-ring",
                  dayIsToday && "text-app",
                )}
              >
                <span className={cn("text-xs leading-none font-semibold", !dayIsToday && "text-muted-foreground")}>{format(d, "EEE")}</span>
                <span className={cn("font-serif text-[26px] leading-none font-medium tabular-nums", dayIsToday && "text-amber-600 dark:text-app")}>{format(d, "d")}</span>
                <TagColorMark colors={colors} size={10} className="mt-0.5" />
              </Link>
              <span
                aria-hidden
                data-slot="entry-dot"
                className={cn("absolute top-5 left-[54px] size-2 -translate-x-1/2 rounded-full ring-4 ring-card", has ? "bg-amber-500 dark:bg-app" : "bg-muted-foreground/40")}
              />
              <DailyJournalEntry
                date={d}
                hasEntry={has}
                waiting={i >= built.days}
                isLinked={linkedDays.has(systemPageId(userId ?? "", "journal", key))}
                placeholder={dayIsToday ? "How did today go?" : "Write about this day…"}
              />
            </div>
          );
        })}
      </div>
      )}
    </div>
  );
});
