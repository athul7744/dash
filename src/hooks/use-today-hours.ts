"use client";

import { useMemo } from "react";

import { useRelativeTimeTick } from "@/hooks/use-relative-time-tick";
import { useTimeGrid } from "@/hooks/use-time-grid";
import { HOURS_IN_DAY } from "@/lib/dashboard/day-ring";
import { hourCellKey, localDateKey, localDayFromKey } from "@/lib/tracker/day-keys";
import { summarizeDay, type DaySummary } from "@/lib/tracker/day-summary";

export interface TodayHours {
  /** What each hour of today holds, midnight first. */
  hours: (string | null)[];
  summary: DaySummary;
  /** Activity name → palette colour, as the tracker grid reads it. */
  colorMap: Record<string, string>;
  now: Date;
  isLoading: boolean;
}

/**
 * Today's hours, read the way the tracker's grid reads them, for the ring and the
 * "Tracked today" section. It re-reads the clock every minute, so the ring's dot
 * moves and a page left open past midnight turns to the new day.
 */
export function useTodayHours(): TodayHours {
  useRelativeTimeTick(60_000);
  const now = new Date();
  const dateKey = localDateKey(now);
  const days = useMemo(() => [localDayFromKey(dateKey)], [dateKey]);
  const { data, colorMap, isLoading } = useTimeGrid(days);

  const { hours, summary } = useMemo(() => {
    const activityAt = (cellKey: string) => data.get(cellKey)?.activityName ?? null;
    return {
      hours: Array.from({ length: HOURS_IN_DAY }, (_, hour) => activityAt(hourCellKey(dateKey, hour))),
      summary: summarizeDay(dateKey, (cellKey) => {
        const activity = activityAt(cellKey);
        return activity ? { activity, hex: "" } : null;
      }),
    };
  }, [data, dateKey]);

  return { hours, summary, colorMap, now, isLoading };
}
