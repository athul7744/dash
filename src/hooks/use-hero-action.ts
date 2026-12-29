"use client";

import { useMemo, useState } from "react";
import { useCachedQuery } from "@/hooks/use-cached-query";
import { startOfHour, subDays } from "date-fns";

import { useCurrentUserId } from "@/hooks/use-current-user-id";
import { journalDayKey } from "@/hooks/use-journal";
import { chooseHeroAction, type HeroActionKind } from "@/lib/dashboard/hero-action";
import { systemPageId } from "@/lib/notes/system-pages";
import type { Task } from "@/lib/powersync/AppSchema";
import { timeOfDayForHour } from "@/lib/shared/greeting";
import { getDueDateInfo } from "@/lib/tasks/tasks";
import { localDateKey, recentNaiveWindow } from "@/lib/tracker/day-keys";

type TaskRow = Task & { id: string };

/**
 * Gathers the live signals (tasks, recent tracking, mood, journal) and returns
 * the hero's chosen next-best-action plus the most-relevant task. `now` is
 * snapshotted at mount so query args stay stable (no per-render re-subscribe).
 */
export function useHeroAction(): {
  kind: HeroActionKind;
  topTask: TaskRow | null;
  yesterdayKey: string;
  ready: boolean;
} {
  const [now] = useState(() => new Date());
  const yesterdayKey = useMemo(() => localDateKey(subDays(now, 1)), [now]);

  // Pending top-level tasks, most-relevant first.
  const { data: pending = [], isLoading: tasksLoading } = useCachedQuery<TaskRow>(
    `SELECT * FROM tasks
     WHERE state = 'pending' AND parent_id IS NULL
     ORDER BY CASE WHEN due_date IS NULL OR due_date = '' THEN 1 ELSE 0 END,
              due_date ASC,
              CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END ASC`,
  );

  // Any tracking in the last 2 hours (UTC-naive window matching the write format).
  // Hours are logged on the hour, so from the hour before this one says the same, and
  // coming back to Dash asks what it asked before.
  const recentArgs = useMemo(() => recentNaiveWindow(startOfHour(now), 1), [now]);
  const { data: recentLogs = [], isLoading: logsLoading } = useCachedQuery<{ n: number }>(
    `SELECT COUNT(*) AS n FROM time_logs WHERE start_timestamp >= ? AND start_timestamp <= ?`,
    recentArgs,
  );

  const localKey = localDateKey(now);
  const { data: ratingRows = [], isLoading: ratingLoading } = useCachedQuery<{ id: string }>(
    `SELECT id FROM daily_ratings WHERE rating_date = ? LIMIT 1`,
    [localKey],
  );

  const { data: yesterdayRatingRows = [], isLoading: yesterdayRatingLoading } = useCachedQuery<{ id: string }>(
    `SELECT id FROM daily_ratings WHERE rating_date = ? LIMIT 1`,
    [yesterdayKey],
  );

  // Today's journal system page (exists once the user has written today).
  const userId = useCurrentUserId();
  const journalPageId = userId ? systemPageId(userId, "journal", journalDayKey(now)) : null;
  const { data: journalPages, isLoading: journalLoading } = useCachedQuery<{ id: string }>(
    "SELECT id FROM pages WHERE id = ? AND deleted_at IS NULL LIMIT 1",
    [journalPageId ?? ""],
  );
  const journalWritten = journalPages.length > 0;

  // Only "ready" once every signal has settled, so the hero can stay empty until
  // the real action is known instead of flashing a default (e.g. mood) first.
  const ready =
    !tasksLoading &&
    !logsLoading &&
    !ratingLoading &&
    !yesterdayRatingLoading &&
    userId !== null &&
    !journalLoading;

  return useMemo(() => {
    let overdueCount = 0;
    let dueTodayCount = 0;
    for (const task of pending) {
      const { when } = getDueDateInfo(task.due_date ? new Date(task.due_date) : undefined);
      if (when === "overdue") overdueCount += 1;
      else if (when === "today") dueTodayCount += 1;
    }

    const kind = chooseHeroAction({
      timeOfDay: timeOfDayForHour(now.getHours()),
      pendingCount: pending.length,
      overdueCount,
      dueTodayCount,
      loggedRecently: (recentLogs[0]?.n ?? 0) > 0,
      moodRatedToday: ratingRows.length > 0,
      moodRatedYesterday: yesterdayRatingRows.length > 0,
      // Assume written until the user id resolves, so we never wrongly nudge the
      // journal on first paint.
      journalWrittenToday: userId === null ? true : journalWritten,
    });

    return { kind, topTask: pending[0] ?? null, yesterdayKey, ready };
  }, [now, pending, recentLogs, ratingRows, yesterdayRatingRows, yesterdayKey, userId, journalWritten, ready]);
}
