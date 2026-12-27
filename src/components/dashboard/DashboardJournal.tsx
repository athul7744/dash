"use client";

import { useMemo, useState } from "react";
import { addDays, format, isAfter, isSameDay, startOfDay, startOfWeek } from "date-fns";

import { DailyJournalEntry } from "@/components/journal/DailyJournalEntry";
import { TagColorMark } from "@/components/tags/TagColorMark";
import { useHighlightsForDays } from "@/hooks/use-highlights";
import { useAllTags } from "@/hooks/use-tags";
import { summarizeDayHighlights } from "@/lib/highlights/highlights";
import { tagColors } from "@/lib/tasks/colors";
import { journalDayKey, useJournalEntryDays } from "@/hooks/use-journal";
import { useCurrentUserId } from "@/hooks/use-current-user-id";
import { useLinkedTargets } from "@/hooks/use-links";
import { systemPageId } from "@/lib/notes/system-pages";
import { cn } from "@/lib/shared/utils";

import { DashSection } from "./DashSection";

const DOW = ["M", "T", "W", "T", "F", "S", "S"];

/**
 * This week's journal, in the journal's yellow: a Mon–Sun strip that marks which days have an entry and where today is, plus the selected day's
 * inline editor (defaults to today). One page per day (see {@link DailyJournalEntry}).
 * A day that is a highlight carries its tag-coloured squircle under the date.
 */
export function DashboardJournal() {
  const [today] = useState(() => new Date());
  const todayStart = useMemo(() => startOfDay(today), [today]);
  const weekStart = useMemo(() => startOfWeek(today, { weekStartsOn: 1 }), [today]);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const entryDays = useJournalEntryDays(days);
  const userId = useCurrentUserId();
  // One query for the week's linked days, rather than one per entry.
  const linkedDays = useLinkedTargets(
    useMemo(() => (userId ? days.map((d) => systemPageId(userId, "journal", journalDayKey(d))) : []), [userId, days]),
  );
  const eventsByDay = useHighlightsForDays(useMemo(() => days.map((d) => journalDayKey(d)), [days]));
  const { tags: allTags } = useAllTags();
  const [selected, setSelected] = useState<Date>(() => today);

  const selKey = journalDayKey(selected);
  const selectedIsToday = isSameDay(selected, today);

  return (
    <DashSection app="journal" id="journal" label="Journal">
      <div role="group" aria-label="Day" className="-mx-1.5 mt-4 mb-[18px] flex gap-1">
        {days.map((d, i) => {
          const key = journalDayKey(d);
          const sel = key === selKey;
          const has = entryDays.has(key);
          const dayIsToday = isSameDay(d, today);
          const isFuture = isAfter(startOfDay(d), todayStart);
          const dayEvents = eventsByDay.get(key);
          const colors = dayEvents ? tagColors(summarizeDayHighlights(dayEvents).tagIds, allTags) : [];
          return (
            <button
              key={key}
              type="button"
              disabled={isFuture}
              onClick={() => setSelected(d)}
              aria-label={[
                format(d, "EEEE, MMMM d"),
                ...(dayEvents ?? []).map((event) => `highlight: ${event.title}`),
              ].join(", ")}
              aria-pressed={sel}
              className={cn(
                "flex h-[70px] min-w-0 flex-1 flex-col items-center justify-center gap-[5px] rounded-[14px] border-[1.5px] border-transparent outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                sel ? "bg-amber-400 text-neutral-950" : isFuture ? "cursor-default opacity-45" : "hover:bg-app/15",
                dayIsToday && !sel && "border-app/50",
              )}
            >
              <span className="text-xs leading-none font-bold">{DOW[i]}</span>
              <span className="font-serif text-[21px] leading-none font-medium">{format(d, "d")}</span>
              <span className="flex h-2.5 items-center gap-1">
                {has ? <span data-slot="entry-dot" className={cn("size-1.5 rounded-full", sel ? "bg-neutral-950" : "bg-amber-500 dark:bg-app")} /> : null}
                {colors.length > 0 ? <TagColorMark colors={colors} size={9} /> : null}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mb-2 flex items-baseline gap-2">
        <span className="font-heading text-xl leading-tight font-bold text-foreground">{format(selected, "EEEE, MMMM d")}</span>
        {selectedIsToday ? (
          <span className="text-xs font-semibold text-app">Today</span>
        ) : null}
      </div>

      <DailyJournalEntry
        key={selKey}
        date={selected}
        hasEntry={entryDays.has(selKey)}
        isLinked={!!userId && linkedDays.has(systemPageId(userId, "journal", selKey))}
        placeholder={selectedIsToday ? "How did today go?" : "Write about this day…"}
      />
    </DashSection>
  );
}
