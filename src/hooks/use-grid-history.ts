"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { GridCell } from "@/components/tracker/TimeGrid";
import type { TimeGridModel } from "@/hooks/use-time-grid";
import { logger } from "@/lib/shared/logger";
import { localDateKey, localDayFromKey } from "@/lib/tracker/day-keys";

/** One thing to take back or do again: a whole stroke, a mood, or a filled year. */
export interface GridStep {
  /** The day it changed, so the screen can go there. */
  dateKey?: string;
  undo: () => void | Promise<void>;
  redo: () => void | Promise<void>;
}

export interface GridHistory {
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  /** The next hours painted are one step, until this is called again. */
  startStroke: () => void;
  setCell: (day: Date, hour: number, existing: GridCell | undefined, activity: string | null) => void;
  setRating: (dateKey: string, score: number) => void;
  /** Adds something done elsewhere. */
  record: (step: GridStep) => void;
}

const MAX_STEPS = 100;

interface HourChange {
  dateKey: string;
  hour: number;
  from: string | null;
  to: string | null;
}

/**
 * Undo and redo for what is painted on a time grid. It lasts as long as the screen
 * does. `onShow` is given the day a step touched, which may be on another week.
 */
export function useGridHistory(grid: Pick<TimeGridModel, "setCell" | "rateDay" | "ratings">, onShow?: (dateKey: string) => void): GridHistory {
  const done = useRef<GridStep[]>([]);
  const undone = useRef<GridStep[]>([]);
  const stroke = useRef<HourChange[] | null>(null);
  // A step that takes a while (a filled year), until it is done.
  const running = useRef<Promise<void> | null>(null);
  const [counts, setCounts] = useState({ done: 0, undone: 0 });
  // A step runs long after the render it was made in, and needs the grid of now.
  const latest = useRef({ grid, onShow });
  useEffect(() => {
    latest.current = { grid, onShow };
  });

  const update = useCallback(() => setCounts({ done: done.current.length, undone: undone.current.length }), []);

  const record = useCallback((step: GridStep) => {
    stroke.current = null;
    done.current = [...done.current, step].slice(-MAX_STEPS);
    undone.current = [];
    update();
  }, [update]);

  const startStroke = useCallback(() => {
    stroke.current = null;
  }, []);

  const setCell = useCallback((day: Date, hour: number, existing: GridCell | undefined, activity: string | null) => {
    const from = existing?.activityName ?? null;
    if (from === activity) return;
    const change: HourChange = { dateKey: localDateKey(day), hour, from, to: activity };
    if (stroke.current) stroke.current.push(change);
    else {
      const changes = [change];
      const paint = (shown: "from" | "to", next: "from" | "to") => {
        for (const { dateKey, hour, ...sides } of changes) {
          void latest.current.grid.setCell(localDayFromKey(dateKey), hour, { activityName: sides[shown] ?? undefined }, sides[next]);
        }
      };
      record({ dateKey: change.dateKey, undo: () => paint("to", "from"), redo: () => paint("from", "to") });
      stroke.current = changes;
    }
    void latest.current.grid.setCell(day, hour, existing, activity);
  }, [record]);

  const setRating = useCallback((dateKey: string, score: number) => {
    const { grid } = latest.current;
    const from = grid.ratings.get(dateKey) ?? null;
    // Picking the score already set clears it.
    const to = from === score ? null : score;
    record({ dateKey, undo: () => latest.current.grid.rateDay(dateKey, from), redo: () => latest.current.grid.rateDay(dateKey, to) });
    grid.rateDay(dateKey, to);
  }, [record]);

  const step = useCallback((back: boolean) => {
    const [source, target] = back ? [done, undone] : [undone, done];
    const next = source.current.at(-1);
    if (!next) return;
    source.current = source.current.slice(0, -1);
    target.current = [...target.current, next];
    stroke.current = null;
    update();
    if (next.dateKey) latest.current.onShow?.(next.dateKey);
    // After the step before it: redoing a year reads what its undo is still taking out.
    const run = () => (back ? next.undo() : next.redo());
    const result = running.current ? running.current.then(run) : run();
    if (!result) return;
    const settled = result
      .catch((error) => logger.error(back ? "Undo failed:" : "Redo failed:", error))
      .then(() => {
        if (running.current === settled) running.current = null;
      });
    running.current = settled;
  }, [update]);
  const undo = useCallback(() => step(true), [step]);
  const redo = useCallback(() => step(false), [step]);

  const canUndo = counts.done > 0;
  const canRedo = counts.undone > 0;
  return useMemo(
    () => ({ canUndo, canRedo, undo, redo, startStroke, setCell, setRating, record }),
    [canUndo, canRedo, undo, redo, startStroke, setCell, setRating, record],
  );
}

/** Ctrl or Cmd with Z, and with Shift+Z or Y, anywhere but in a text field. */
export function useUndoKeys({ undo, redo }: Pick<GridHistory, "undo" | "redo">, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.defaultPrevented) return;
      const key = event.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      if ((event.target as Element | null)?.closest?.("input, textarea, [contenteditable=true], [role=dialog]")) return;
      event.preventDefault();
      if (key === "y" || event.shiftKey) redo();
      else undo();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [enabled, undo, redo]);
}
