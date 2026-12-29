"use client";

import { useMemo } from "react";

import { useCachedQuery } from "@/hooks/use-cached-query";
import { useHighlights } from "@/hooks/use-highlights";
import { useMoods } from "@/hooks/use-moods";
import type { Highlight } from "@/lib/highlights/highlights";
import { stripRefs } from "@/lib/links/tokens";
import { extractNoteText } from "@/lib/notes/notes-content";
import { moodByValue, type Mood } from "@/lib/tracker/moods";

/** What one earlier year holds for the same date. */
export interface PastDay {
  dateKey: string;
  year: string;
  /** The journal entry as plain text; "" when nothing was written. */
  journal: string;
  mood: Mood | null;
  highlights: Highlight[];
}

/**
 * The same date in earlier years: its journal, mood and highlights, newest year
 * first. A year with none of them is left out. 29 February finds only leap years.
 */
export function useOnThisDay(dateKey: string): { days: PastDay[]; isLoading: boolean } {
  const sameDate = `____${dateKey.slice(4)}`;

  const { data: entries, isLoading: loadingEntries } = useCachedQuery<{ day: string; content: string | null }>(
    `SELECT json_extract(p.properties, '$.key') AS day, b.content AS content
     FROM pages p JOIN blocks b ON b.page_id = p.id
     WHERE json_extract(p.properties, '$.kind') = 'journal'
       AND json_extract(p.properties, '$.key') LIKE ? AND json_extract(p.properties, '$.key') < ?
       AND p.deleted_at IS NULL AND b.deleted_at IS NULL
     ORDER BY b.sort_rank`,
    [sameDate, dateKey],
  );
  const { data: ratings, isLoading: loadingRatings } = useCachedQuery<{ day: string; score: number | null }>(
    "SELECT rating_date AS day, score FROM daily_ratings WHERE rating_date LIKE ? AND rating_date < ?",
    [sameDate, dateKey],
  );
  const { events, isLoading: loadingHighlights } = useHighlights();
  const moods = useMoods();

  const days = useMemo(() => {
    const byDay = new Map<string, PastDay>();
    const on = (day: string) => {
      let past = byDay.get(day);
      if (!past) byDay.set(day, (past = { dateKey: day, year: day.slice(0, 4), journal: "", mood: null, highlights: [] }));
      return past;
    };
    for (const { day, content } of entries) {
      const text = stripRefs(extractNoteText(content));
      if (text) on(day).journal = [on(day).journal, text].filter(Boolean).join(" ");
    }
    for (const { day, score } of ratings) {
      const mood = moodByValue(moods, score);
      if (mood) on(day).mood = mood;
    }
    for (const highlight of events) {
      if (highlight.at.slice(4) === dateKey.slice(4) && highlight.at < dateKey) on(highlight.at).highlights.push(highlight);
    }
    return [...byDay.values()].sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }, [dateKey, entries, ratings, events, moods]);

  return { days, isLoading: loadingEntries || loadingRatings || loadingHighlights };
}
