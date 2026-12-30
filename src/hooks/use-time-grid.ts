"use client";

/**
 * The tracker grid's data and writes, for any set of days.
 *
 * The week workspace and the Day surface paint the same cells, so the reading,
 * the optimistic layer and the two writers live here rather than in either
 * screen. What stays with the caller is the brush: this exposes `setCell`, an
 * intent ("this hour becomes that activity, or nothing"), and each surface maps
 * its own toolbar onto it.
 *
 * **The day convention is the tracker's own.** A cell's timestamp is UTC-naive —
 * local wall-clock parts stamped into a UTC instant — so a day is keyed by the
 * UTC date of that instant, while `daily_ratings.rating_date` is the local date.
 * Both derivations live in `lib/tracker/day-keys.ts`; nothing here should grow
 * its own (see the UTC-naive migration note in the docs).
 *
 * Writes are optimistic: a painted cell shows immediately, the debounced write
 * follows, and the optimistic entry is dropped once the persisted row matches.
 * That reconciliation happens at render time, guarded on the source data's
 * identity, so it costs no extra render pass.
 */


import { useCachedQuery } from "@/hooks/use-cached-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { v4 as uuidv4 } from "uuid";

import { useMoods } from "@/hooks/use-moods";
import type { GridCell, GridData } from "@/components/tracker/TimeGrid";
import { db } from "@/lib/powersync/db";
import type { ActivityType, DailyRating, TimeLog } from "@/lib/powersync/AppSchema";
import { getCurrentUserId } from "@/lib/shared/auth";
import {
  cancelExecute,
  cancelUpdate,
  debouncedExecute,
  debouncedUpdate,
} from "@/lib/shared/debounced-update";
import { DEFAULT_ACTIVITY_CATEGORY, type ActivityCategory } from "@/lib/tracker/activities";
import { haptic } from "@/lib/shared/haptics";
import { hourCellKey, localDateKey, utcDateKey, utcDayBounds } from "@/lib/tracker/day-keys";
import type { Mood } from "@/lib/tracker/moods";
import { setDailyRating } from "@/lib/tracker/ratings";

interface OptimisticTimeLogChange {
  rowId: string;
  activityName: string | null;
}

interface OptimisticRatingChange {
  score: number | null;
}

export interface TimeGridModel {
  /** Painted cells for `days`, optimistic edits folded in. */
  data: GridData;
  /** Local date key → mood score, optimistic edits folded in. */
  ratings: Map<string, number>;
  activityTypes: (ActivityType & { id: string })[];
  colorMap: Record<string, string>;
  categoryMap: Record<string, ActivityCategory>;
  moods: Mood[];
  isLoading: boolean;
  /**
   * Unsaved edits within `days`, so a surface showing the same data another way
   * (the year grids) reflects a cell the moment it is painted.
   */
  optimisticTimeLogs: Map<string, OptimisticTimeLogChange>;
  optimisticRatings: Map<string, OptimisticRatingChange>;
  /** Paint one hour, or clear it with `null`. No-ops when nothing would change. */
  setCell: (day: Date, hour: number, existing: GridCell | undefined, activity: string | null) => Promise<void>;
  /** Set the day's mood, or clear it by picking the one already set. */
  setRating: (dateKey: string, score: number) => void;
  /** Set the day's mood to exactly this, or clear it with null. */
  rateDay: (dateKey: string, score: number | null) => void;
}

/** A copy of the map with one entry set, or removed with null. */
function withEntry<T>(prev: Map<string, T>, key: string, entry: T | null): Map<string, T> {
  // The same again is no change, and a new map would draw the whole grid once more.
  if (entry === null ? !prev.has(key) : prev.get(key) === entry) return prev;
  const next = new Map(prev);
  if (entry === null) next.delete(key);
  else next.set(key, entry);
  return next;
}

const NO_DAYS: ReadonlySet<string> = new Set();

export function useTimeGrid(days: Date[]): TimeGridModel {
  const [optimisticTimeLogs, setOptimisticTimeLogs] = useState<Map<string, OptimisticTimeLogChange>>(new Map());
  const [optimisticRatings, setOptimisticRatings] = useState<Map<string, OptimisticRatingChange>>(new Map());
  // The last thing asked of each cell, recorded as it is asked. A drag paints several
  // hours between renders, so state read back after a render would still be missing
  // the newest ones and their writes would be dropped as overtaken.
  const requestedCellsRef = useRef(new Map<string, OptimisticTimeLogChange>());

  const { data: activityTypes, isLoading: loadingActivities } = useCachedQuery<ActivityType & { id: string }>(
    "SELECT * FROM activity_types ORDER BY created_at ASC",
  );
  const moods = useMoods();

  const colorMap = useMemo(
    () => Object.fromEntries(activityTypes.map((activity) => [activity.name, activity.color ?? "teal"])),
    [activityTypes],
  );

  const categoryMap = useMemo<Record<string, ActivityCategory>>(
    () =>
      Object.fromEntries(
        activityTypes.map((activity) => [
          activity.name,
          (activity.category as ActivityCategory) ?? DEFAULT_ACTIVITY_CATEGORY,
        ]),
      ),
    [activityTypes],
  );

  // The window covers whole days, so one bound pair spans the whole set.
  const [rangeStart] = utcDayBounds(localDateKey(days[0]));
  const [, rangeEnd] = utcDayBounds(localDateKey(days[days.length - 1]));
  const dayKeys = useMemo(() => new Set(days.map((day) => localDateKey(day))), [days]);

  // Cached per week, so stepping back to a week you were just looking at — or
  // returning to the tracker at all — shows it rather than rebuilding it.
  const { data: logs, isLoading: loadingLogs, isStale: staleLogs } = useCachedQuery<TimeLog & { id: string }>(
    `SELECT id, activity_name, start_timestamp, duration_minutes
     FROM time_logs
     WHERE start_timestamp >= ? AND start_timestamp <= ?
     ORDER BY start_timestamp ASC`,
    [rangeStart, rangeEnd],
  );

  const gridData: GridData = useMemo(() => {
    const map: GridData = new Map();
    for (const log of logs) {
      const timestamp = new Date(log.start_timestamp!);
      map.set(hourCellKey(utcDateKey(timestamp), timestamp.getUTCHours()), {
        id: log.id,
        activityName: log.activity_name ?? undefined,
      });
    }
    return map;
  }, [logs]);

  const mergedGridData: GridData = useMemo(() => {
    const map: GridData = new Map(gridData);

    optimisticTimeLogs.forEach((change, cellKey) => {
      const [dateKey] = cellKey.split("|");
      if (!dayKeys.has(dateKey)) return;

      if (change.activityName === null) {
        map.delete(cellKey);
        return;
      }

      map.set(cellKey, { id: change.rowId, activityName: change.activityName });
    });

    return map;
  }, [dayKeys, gridData, optimisticTimeLogs]);

  const { data: ratingRows, isLoading: loadingRatings, isStale: staleRatings } = useCachedQuery<DailyRating & { id: string }>(
    "SELECT * FROM daily_ratings WHERE rating_date >= ? AND rating_date <= ?",
    [localDateKey(days[0]), localDateKey(days[days.length - 1])],
  );

  const ratingsMap = useMemo(
    () =>
      new Map(
        ratingRows.filter((row) => row.rating_date).map((row) => [row.rating_date as string, row.score as number]),
      ),
    [ratingRows],
  );

  // What has loaded by the time an awaited lookup returns, which may be newer than
  // what the click saw.
  const loadedRef = useRef<{ cells: GridData; days: ReadonlySet<string> }>({ cells: gridData, days: NO_DAYS });
  useEffect(() => {
    // Until these days' rows are in, the ones held are the last days'.
    loadedRef.current = { cells: gridData, days: loadingLogs || staleLogs ? NO_DAYS : dayKeys };
  }, [dayKeys, gridData, loadingLogs, staleLogs]);

  const mergedRatingsMap = useMemo(() => {
    const map = new Map(ratingsMap);

    optimisticRatings.forEach((change, dateKey) => {
      if (!dayKeys.has(dateKey)) return;

      if (change.score === null) {
        map.delete(dateKey);
        return;
      }

      map.set(dateKey, change.score);
    });

    return map;
  }, [dayKeys, optimisticRatings, ratingsMap]);

  // Drop optimistic entries once the persisted data catches up. Render-time
  // reconciliation guarded on the source data's identity, rather than an effect,
  // so there's no extra cascading-render pass.
  const [logReconcileKey, setLogReconcileKey] = useState<{ keys: typeof dayKeys; grid: typeof gridData }>({
    keys: dayKeys,
    grid: gridData,
  });
  // Not while these days' rows are still to come: no row yet isn't an empty hour.
  if (!loadingLogs && !staleLogs && (logReconcileKey.keys !== dayKeys || logReconcileKey.grid !== gridData)) {
    setLogReconcileKey({ keys: dayKeys, grid: gridData });
    setOptimisticTimeLogs((prev) => {
      let didChange = false;
      const next = new Map(prev);

      prev.forEach((change, cellKey) => {
        const [dateKey] = cellKey.split("|");
        if (!dayKeys.has(dateKey)) return;

        const persisted = gridData.get(cellKey);
        const matchesPersisted = change.activityName === null
          ? !persisted
          : persisted?.id === change.rowId && persisted.activityName === change.activityName;

        if (matchesPersisted) {
          next.delete(cellKey);
          didChange = true;
        }
      });

      return didChange ? next : prev;
    });
  }

  const [ratingReconcileKey, setRatingReconcileKey] = useState<{
    keys: typeof dayKeys;
    scores: typeof ratingsMap;
  }>({ keys: dayKeys, scores: ratingsMap });
  if (!loadingRatings && !staleRatings && (ratingReconcileKey.keys !== dayKeys || ratingReconcileKey.scores !== ratingsMap)) {
    setRatingReconcileKey({ keys: dayKeys, scores: ratingsMap });
    setOptimisticRatings((prev) => {
      let didChange = false;
      const next = new Map(prev);

      prev.forEach((change, dateKey) => {
        if (!dayKeys.has(dateKey)) return;

        if ((ratingsMap.get(dateKey) ?? null) === change.score) {
          next.delete(dateKey);
          didChange = true;
        }
      });

      return didChange ? next : prev;
    });
  }

  const scopedOptimisticTimeLogs = useMemo(() => {
    const map = new Map<string, OptimisticTimeLogChange>();
    optimisticTimeLogs.forEach((change, cellKey) => {
      if (dayKeys.has(cellKey.split("|")[0])) map.set(cellKey, change);
    });
    return map;
  }, [dayKeys, optimisticTimeLogs]);

  const scopedOptimisticRatings = useMemo(() => {
    const map = new Map<string, OptimisticRatingChange>();
    optimisticRatings.forEach((change, dateKey) => {
      if (dayKeys.has(dateKey)) map.set(dateKey, change);
    });
    return map;
  }, [dayKeys, optimisticRatings]);

  const rateDay = useCallback(
    (dateKey: string, score: number | null) => {
      // Nothing to stand in for once the row on screen already says it. A day that
      // isn't on screen has no row loaded, which says nothing.
      const shown = !loadingRatings && !staleRatings && dayKeys.has(dateKey) && score === (ratingsMap.get(dateKey) ?? null);
      setOptimisticRatings((prev) => withEntry(prev, dateKey, shown ? null : { score }));
      void setDailyRating(dateKey, score);
    },
    [dayKeys, loadingRatings, ratingsMap, staleRatings],
  );

  // Picking the score already set clears it — the toggle the grid expects.
  const setRating = useCallback(
    (dateKey: string, score: number) => rateDay(dateKey, mergedRatingsMap.get(dateKey) === score ? null : score),
    [mergedRatingsMap, rateDay],
  );

  const setCell = useCallback(
    async (day: Date, hour: number, existing: GridCell | undefined, activity: string | null) => {
      if (activity === (existing?.activityName ?? null)) return;
      haptic();

      const dateKey = localDateKey(day);
      const cellKey = hourCellKey(dateKey, hour);
      const insertKey = `time-log:${cellKey}`;
      const request = { rowId: uuidv4(), activityName: activity };
      requestedCellsRef.current.set(cellKey, request);
      cancelExecute(insertKey);
      // Nothing to stand in for when what has loaded already says it.
      // A day that isn't on screen, which undo can reach, has loaded nothing.
      const shown = () => loadedRef.current.days.has(dateKey) && (loadedRef.current.cells.get(cellKey)?.activityName ?? null) === activity;
      setOptimisticTimeLogs((prev) => withEntry(prev, cellKey, shown() ? null : request));

      // The saved row is asked of the database. What has loaded can be the last
      // days' rows, or still hold one that was just deleted: trusting it would give
      // the hour two rows, or save over none.
      const [userId, rows] = await Promise.all([
        getCurrentUserId(),
        db.getAll<{ id: string; activity_name: string | null; start_timestamp: string }>(
          "SELECT id, activity_name, start_timestamp FROM time_logs WHERE start_timestamp >= ? AND start_timestamp <= ?",
          utcDayBounds(dateKey),
        ),
      ]);
      if (requestedCellsRef.current.get(cellKey) !== request) return;
      requestedCellsRef.current.delete(cellKey);
      // Matched by hour and not by text: synced rows spell the same instant differently.
      const saved = rows.find(({ start_timestamp }) => new Date(start_timestamp).getUTCHours() === hour);

      if (!saved) {
        if (activity === null) return;
        setOptimisticTimeLogs((prev) => withEntry(prev, cellKey, request));
        // Local wall-clock parts as a UTC instant: the tracker's storage contract.
        const isoTimestamp = new Date(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate(), hour)).toISOString();
        debouncedExecute(
          `INSERT INTO time_logs (id, user_id, activity_name, start_timestamp, duration_minutes, created_at)
         VALUES (?, ?, ?, ?, 60, ?)`,
          [request.rowId, userId, activity, isoTimestamp, new Date().toISOString()],
          insertKey,
        );
        return;
      }

      const deleteKey = `time-log:${saved.id}`;
      cancelExecute(deleteKey);
      if (activity !== null && activity !== saved.activity_name) {
        debouncedUpdate(saved.id, "activity_name", activity, "time_logs");
      } else {
        cancelUpdate(saved.id, "activity_name", "time_logs");
        if (activity === null) debouncedExecute("DELETE FROM time_logs WHERE id = ?", [saved.id], deleteKey);
      }
      setOptimisticTimeLogs((prev) => withEntry(prev, cellKey, shown() ? null : { rowId: saved.id, activityName: activity }));
    },
    [],
  );

  return {
    data: mergedGridData,
    ratings: mergedRatingsMap,
    activityTypes,
    colorMap,
    categoryMap,
    moods,
    isLoading: loadingActivities || loadingLogs,
    optimisticTimeLogs: scopedOptimisticTimeLogs,
    optimisticRatings: scopedOptimisticRatings,
    setCell,
    setRating,
    rateDay,
  };
}
