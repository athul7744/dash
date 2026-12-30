"use client";

import { useCachedQuery } from "@/hooks/use-cached-query";
import { AnimatePresence, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMounted } from "@/hooks/use-mounted";
import { format, startOfYear, endOfYear, eachDayOfInterval, getMonth, isEqual, startOfDay } from "date-fns";
import { EmptyState } from "@/components/shell/EmptyState";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/shared/utils";
import { DEFAULT_ACTIVITY_CATEGORY, type ActivityCategory } from "@/lib/tracker/activities";
import { TimeLog, ActivityType } from "@/lib/powersync/AppSchema";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { localDateKey, hourCellKey, localDayFromKey } from "@/lib/tracker/day-keys";
import { summarizeDay } from "@/lib/tracker/day-summary";
import { computeActivityYearInsights } from "@/lib/tracker/year-insights";
import { ActivityYearInsights } from "@/components/tracker/year-insights";
import { COLOR_HEX } from "./widgets/types";
import { DayPopover } from "./DayPopover";
import { HighlightDialog } from "@/components/day/HighlightDialog";
import { summarizeDayHighlights, type Highlight } from "@/lib/highlights/highlights";
import { YearHighlightPins, type YearPin } from "./YearHighlightPins";
import { YearPinsToggle, YearViewControls } from "./YearViewControls";
import { useHighlightDays } from "@/hooks/use-highlights";
import { useAllTags } from "@/hooks/use-tags";
import { tagColors } from "@/lib/tasks/colors";
import { ActivityPillStrip } from "./ActivityPillStrip";
import { YearActivityGridSkeleton } from "./YearGridSkeletons";

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Canvas grid constants
const LABEL_COL_WIDTH = 44;
const PHONE_LABEL_COL_WIDTH = 30;
const HEADER_HEIGHT = 22;
const MIN_CELL_SIZE = 12;
const CELL_SIZE_STEPS = [12, 13, 14, 15, 16, 17] as const;
const CELL_GAP = 3;
const PHONE_CELL_GAP = 2;
const FRAME_HORIZONTAL_INSET = 8;
const VISIBLE_DAY_ROWS = 42;
const CELL_SIZE_STEP_WIDTH = 56;
const YEAR_VIEW_SHELL_CLASS = "w-full";
/** Below this the framed grid stretches to the page's width instead of capping. */
const FULL_WIDTH_BREAKPOINT = 768;
/** Longer than the view takes to come in. */
const REST_MS = 450;
/** iOS draws nothing at all on a canvas past 16.7 million pixels. */
const MAX_CANVAS_PIXELS = 16_000_000;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

/**
 * The grid's measurements. A phone gets the whole year edge to edge, scrolling with
 * the page; wider screens get a framed window onto it, six weeks tall, so the
 * insights can sit beside it.
 */
function getGridMetrics(containerWidth: number, isPhone: boolean, dayCount: number) {
  if (isPhone) {
    const labelColWidth = PHONE_LABEL_COL_WIDTH;
    const cellStride = Math.max(0, containerWidth - labelColWidth) / HOURS.length;
    return {
      cellRadius: 3,
      cellSize: Math.max(0, cellStride - PHONE_CELL_GAP),
      cellStride,
      contentWidth: containerWidth,
      frameInset: 0,
      gridWidth: HOURS.length * cellStride,
      labelColWidth,
      viewportWidth: containerWidth,
      viewportHeight: HEADER_HEIGHT + dayCount * cellStride,
    };
  }

  const fillsWidth = containerWidth > 0 && containerWidth < FULL_WIDTH_BREAKPOINT;
  const labelColWidth = LABEL_COL_WIDTH;
  const availableWidth = Math.max(0, containerWidth - labelColWidth - FRAME_HORIZONTAL_INSET * 2);
  const extraWidth = Math.max(0, availableWidth - HOURS.length * (MIN_CELL_SIZE + CELL_GAP));
  const strideLimitedStepIndex = Math.max(0, Math.floor(availableWidth / HOURS.length) - MIN_CELL_SIZE - CELL_GAP);
  const stepIndex = clamp(
    Math.min(Math.floor(extraWidth / CELL_SIZE_STEP_WIDTH), strideLimitedStepIndex),
    0,
    CELL_SIZE_STEPS.length - 1,
  );
  const baseCellSize = CELL_SIZE_STEPS[stepIndex];
  const unusedWidth = Math.max(0, availableWidth - HOURS.length * (baseCellSize + CELL_GAP));
  const cellSize = fillsWidth ? baseCellSize + unusedWidth / HOURS.length : baseCellSize;
  const cellStride = cellSize + CELL_GAP;
  const contentWidth = labelColWidth + HOURS.length * cellStride;
  const frameWidth = contentWidth + FRAME_HORIZONTAL_INSET * 2;

  return {
    cellRadius: clamp(Math.round(cellSize / 4), 3, 5),
    cellSize,
    cellStride,
    contentWidth,
    frameInset: FRAME_HORIZONTAL_INSET,
    gridWidth: HOURS.length * cellStride,
    labelColWidth,
    viewportWidth: containerWidth > 0 ? (fillsWidth ? containerWidth : Math.min(containerWidth, frameWidth)) : frameWidth,
    viewportHeight: HEADER_HEIGHT + VISIBLE_DAY_ROWS * cellStride,
  };
}

interface YearActivityGridProps {
  year: number;
  onDayClick?: (date: Date) => void;
  /** Optional element rendered to the left of the activity filter toolbar */
  headerLeft?: React.ReactNode;
  optimisticTimeLogs?: Map<string, { activityName: string | null }>;
  /**
   * Whether this view is the one on screen. A hidden view stays mounted (the
   * workspace keeps each tab alive so returning to it is instant), but its
   * floating Insights button is portalled to <body>, where the wrapper's
   * `hidden` can't reach it — so it has to be told.
   */
  active?: boolean;
}

export function YearActivityGrid({ year, onDayClick, headerLeft, optimisticTimeLogs: unsaved, active = true }: YearActivityGridProps) {
  // None given and none there are the same, so showing the view again draws nothing anew.
  const optimisticTimeLogs = unsaved?.size ? unsaved : undefined;
  const [activeFilter, setActiveFilter] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [popoverPos, setPopoverPos] = useState<{ x: number; y: number } | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<Highlight | null>(null);
  // Portal the mobile FAB to <body> so it's fixed to the viewport (not the
  // scrolling/animated view container) and lines up with the app-switcher FAB.
  const mounted = useMounted();
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);

  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const updateWidth = () => {
      const nextWidth = element.clientWidth;
      setContainerWidth((prev) => (prev === nextWidth ? prev : nextWidth));
    };

    updateWidth();

    const observer = new ResizeObserver(() => updateWidth());
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Close popover on click outside
  useEffect(() => {
    if (!selectedDay) return;
    const handler = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setSelectedDay(null);
        setPopoverPos(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [selectedDay]);

  const yearStart = format(startOfYear(new Date(year, 0, 1)), "yyyy-MM-dd'T'00:00:00'+00:00'");
  const yearEnd = format(endOfYear(new Date(year, 0, 1)), "yyyy-MM-dd'T'23:59:59'+00:00'");

  const { data: activityTypes, isLoading: loadingTypes } = useCachedQuery<ActivityType & { id: string }>(
    "SELECT * FROM activity_types ORDER BY created_at ASC"
  );

  const { data: logs, isLoading: loadingLogs } = useCachedQuery<TimeLog & { id: string }>(
    `SELECT activity_name, start_timestamp FROM time_logs
     WHERE start_timestamp >= ? AND start_timestamp <= ?
     ORDER BY start_timestamp ASC`,
    [yearStart, yearEnd]
  );

  const colorMap = useMemo(
    () => Object.fromEntries(activityTypes.map((a) => [a.name, a.color ?? "teal"])),
    [activityTypes]
  );

  const categoryMap = useMemo(
    () => Object.fromEntries(activityTypes.map((a) => [a.name, (a.category as ActivityCategory) ?? DEFAULT_ACTIVITY_CATEGORY])) as Record<string, ActivityCategory>,
    [activityTypes]
  );

  const cellMap = useMemo(() => {
    const map = new Map<string, { color: string; activity: string }>();
    for (const log of logs) {
      const ts = new Date(log.start_timestamp!);
      const dateKey = ts.toISOString().slice(0, 10);
      const hourKey = String(ts.getUTCHours()).padStart(2, "0");
      const color = colorMap[log.activity_name ?? ""] ?? "teal";
      map.set(`${dateKey}|${hourKey}`, { color, activity: log.activity_name ?? "" });
    }

    optimisticTimeLogs?.forEach((change, cellKey) => {
      const [dateKey] = cellKey.split("|");
      if (dateKey.slice(0, 4) !== String(year)) return;

      if (change.activityName === null) {
        map.delete(cellKey);
        return;
      }

      map.set(cellKey, {
        color: colorMap[change.activityName] ?? "teal",
        activity: change.activityName,
      });
    });

    return map;
  }, [colorMap, logs, optimisticTimeLogs, year]);

  // Highlights for this year: a `Set.has` per day row while painting, and the
  // day's events for the popover.
  const { events: allHighlights, byDay: highlightsByDay } = useHighlightDays(year);
  const { tags: allTags } = useAllTags();

  const allDays = useMemo(
    () => eachDayOfInterval({ start: startOfYear(new Date(year, 0, 1)), end: endOfYear(new Date(year, 0, 1)) }),
    [year]
  );

  // Build legend: unique activities that appear in data
  const legend = useMemo(() => {
    const seen = new Map<string, string>();
    for (const { activity, color } of cellMap.values()) {
      if (activity && !seen.has(activity)) seen.set(activity, color);
    }
    return Array.from(seen.entries()).map(([name, colorKey]) => ({ name, colorKey }));
  }, [cellMap]);

  // Day summary for selected day
  const daySummary = useMemo(() => {
    if (!selectedDay) return null;
    return summarizeDay(localDateKey(selectedDay), (hourKey) => {
      const cell = cellMap.get(hourKey);
      return cell && { activity: cell.activity, hex: COLOR_HEX[cell.color] || "#6b7280" };
    });
  }, [selectedDay, cellMap]);

  // Year rollups for the insights panel — one pass over the already-built
  // cellMap (each entry is one logged hour); future-dated logs are excluded.
  const yearInsights = useMemo(
    () => computeActivityYearInsights({ cellMap, categoryMap, year, now: new Date() }),
    [cellMap, categoryMap, year],
  );

  const isPhone = useMediaQuery("(max-width: 639px)");
  const gridMetrics = useMemo(
    () => getGridMetrics(containerWidth, isPhone, allDays.length),
    [containerWidth, isPhone, allDays.length],
  );

  // Each marked day's anchor, in the grid's own coordinates: the canvas has no
  // per-day cells to measure, so a row's arithmetic gives the point exactly.
  // `YearHighlightPins` measures the bubbles and fans them out along the row.
  const highlightAnchors: YearPin[] = useMemo(() => {
    if (!pinsOpen) return [];
    const { cellStride, frameInset, labelColWidth } = gridMetrics;

    return allDays.flatMap((day, row) => {
      const key = format(day, "yyyy-MM-dd");
      const highlights = highlightsByDay.get(key);
      if (!highlights?.length) return [];
      const summary = summarizeDayHighlights(highlights);
      return [{
        id: key,
        anchorX: frameInset + labelColWidth + 2,
        // The row's centreline, so the bubble sits level with its day and the
        // leader runs along the row rather than pointing at a corner.
        anchorY: HEADER_HEIGHT + row * cellStride + cellStride / 2,
        label: summary.label,
        emoji: summary.emoji,
        tagColors: tagColors(summary.tagIds, allTags),
        eventIds: summary.eventIds,
        extra: summary.eventIds.length > 1 ? summary.eventIds.length - 1 : 0,
      }];
    });
  }, [pinsOpen, allDays, highlightsByDay, gridMetrics, allTags]);

  if (loadingTypes || loadingLogs) {
    return (
      <div ref={containerRef} className={YEAR_VIEW_SHELL_CLASS}>
        <YearActivityGridSkeleton headerLeft={headerLeft} />
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div ref={containerRef} className={cn(YEAR_VIEW_SHELL_CLASS, "space-y-4")}>
        {headerLeft ? <div className="flex">{headerLeft}</div> : null}
        <EmptyState>No hours tracked in {year}.</EmptyState>
      </div>
    );
  }

  return (
    <div ref={containerRef} className={cn(YEAR_VIEW_SHELL_CLASS, "space-y-4")}>
      {/* The year and the activities that appear in it. On a phone they scroll as one
          row; picking an activity dims the rest of the grid. */}
      <div className="flex items-start gap-2 [touch-action:pan-x_pan-y] max-sm:-mx-3 max-sm:overflow-x-auto max-sm:overscroll-x-contain max-sm:px-3">
        {headerLeft}
        {/* From `lg` the flag lives in the insights panel beside the grid, and
            Insights is that panel. */}
        <YearViewControls
          pinCount={allHighlights.length}
          pinsOpen={pinsOpen}
          onTogglePins={() => setPinsOpen((open) => !open)}
          onOpenInsights={() => setSummaryOpen(true)}
          hasSidePanel
          mounted={mounted}
          active={active}
        />
        <ActivityPillStrip
          items={legend}
          active={activeFilter}
          onSelect={setActiveFilter}
          className="max-sm:flex-none max-sm:overflow-visible"
        />
      </div>

      {/* Day popover */}
      <AnimatePresence>
        {daySummary && selectedDay && popoverPos && (
          <DayPopover
            ref={popoverRef}
            day={selectedDay}
            position={popoverPos}
            activities={daySummary.activities}
            totalHours={daySummary.totalHours}
            showBars
            onClose={() => { setSelectedDay(null); setPopoverPos(null); }}
            onEditDay={() => { onDayClick?.(selectedDay); setSelectedDay(null); setPopoverPos(null); }}
            highlights={highlightsByDay.get(localDateKey(selectedDay))}
          />
        )}
      </AnimatePresence>

      {/* Canvas grid + the year summary as a side column on desktop. The grid
          caps at ~540px, so the panel only fits alongside it at lg+; below that
          the summary opens from a floating button (see below). The pair is
          centered together on desktop. */}
      <div className="flex flex-col items-center gap-4 lg:flex-row lg:items-start lg:justify-center lg:gap-6">
        <ActivityCanvas
          framed={!isPhone}
          allDays={allDays}
          cellMap={cellMap}
          highlightPins={highlightAnchors}
          onPinSelect={(id) => setEditingEvent(allHighlights.find((event) => event.id === id) ?? null)}
          activeFilter={activeFilter}
          gridMetrics={gridMetrics}
          selectedDay={selectedDay}
          onDaySelect={(day, e) => {
            setSelectedDay((prev) => {
              const isSelected = prev && isEqual(startOfDay(day), startOfDay(prev));
              if (isSelected) {
                setPopoverPos(null);
                return null;
              }
              const x = Math.min(e.clientX + 8, window.innerWidth - 256);
              const y = Math.min(e.clientY - 20, window.innerHeight - 260);
              setPopoverPos({ x: Math.max(8, x), y: Math.max(8, y) });
              return day;
            });
          }}
        />

        {/* Height pinned to the grid's viewport so the panel matches the grid;
            inside, only the activities list scrolls. */}
        <aside className="hidden lg:block lg:w-80 lg:shrink-0" style={{ height: gridMetrics.viewportHeight }}>
          <div className="flex h-full flex-col rounded-[18px] border border-border bg-card p-4">
            <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
              <h3 className="font-heading text-[17px] leading-none font-bold text-foreground">This year</h3>
              <YearPinsToggle
                pinCount={allHighlights.length}
                pinsOpen={pinsOpen}
                onToggle={() => setPinsOpen((open) => !open)}
              />
            </div>
            <div className="min-h-0 flex-1">
              <ActivityYearInsights insights={yearInsights} fill />
            </div>
          </div>
        </aside>
      </div>

      <HighlightDialog
        open={editingEvent !== null}
        onOpenChange={(next) => {
          if (!next) setEditingEvent(null);
        }}
        date={localDayFromKey(editingEvent?.at ?? localDateKey(new Date()))}
        event={editingEvent}
      />

      <Dialog open={summaryOpen && active} onOpenChange={setSummaryOpen}>
        <DialogContent className="grid max-h-[85vh] grid-rows-[auto_minmax(0,1fr)]">
          <DialogTitle dot={false}>Hours in {year}</DialogTitle>
          <div className="min-h-0">
            <ActivityYearInsights insights={yearInsights} fill />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** A cell's opacity for a given filter: matches → 1, others dimmed, empty faint. */
function cellFilterAlpha(hasHex: boolean, activity: string | undefined, filter: string | null): number {
  if (!filter) return hasHex ? 1 : 0.1;
  if (!hasHex) return 0.05;
  return activity === filter ? 1 : 0.15;
}

const FILTER_ANIM_MS = 220;

/** Canvas-based activity grid — renders 8,760 cells as pixels for smooth scroll/filter */
function ActivityCanvas({ framed, allDays, cellMap, highlightPins, onPinSelect, activeFilter, gridMetrics, selectedDay, onDaySelect }: {
  /** Draw it as a card with its own scroll. Off, it is as long as the year and scrolls with the page. */
  framed: boolean;
  allDays: Date[];
  cellMap: Map<string, { activity: string; color: string }>;
  /** Anchors to lay over the grid (the highlights toggle); the pins place themselves. */
  highlightPins: YearPin[];
  /** Opens one pin's event for editing. */
  onPinSelect: (eventId: string) => void;
  activeFilter: string | null;
  gridMetrics: ReturnType<typeof getGridMetrics>;
  selectedDay: Date | null;
  onDaySelect: (day: Date, e: React.MouseEvent) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tooltip, setTooltip] = useState<{ text: string; x: number; y: number } | null>(null);
  const hoveredRowRef = useRef<number | null>(null);
  const needsRedrawRef = useRef(false);
  const reduceMotion = useReducedMotion();

  // Filter selection is crossfaded on the canvas (cheap: one redraw loop, no DOM
  // transitions). `from`/`to` hold the previous and current filter; `progress`
  // eases 0→1 across the change, interpolating each cell's alpha.
  const fromFilterRef = useRef<string | null>(activeFilter);
  const toFilterRef = useRef<string | null>(activeFilter);
  const filterProgressRef = useRef(1);
  const filterRafRef = useRef<number | null>(null);
  const { cellRadius, cellSize, cellStride, frameInset, gridWidth, labelColWidth, viewportHeight } = gridMetrics;
  const gridHeight = Math.round(allDays.length * cellStride);
  // Resolve theme colors (cached, only recomputes when grid dimensions change)
  const themeColors = useMemo(() => {
    if (typeof document === "undefined") return { fgHighlight: "transparent", fgHover: "transparent", mutedBg: "transparent" };
    const tempEl = document.createElement("div");
    tempEl.style.position = "absolute";
    tempEl.style.visibility = "hidden";
    tempEl.style.pointerEvents = "none";
    document.body.appendChild(tempEl);
    const getColor = (varName: string, opacity = 1) => {
      tempEl.style.color = `var(${varName})`;
      const computed = getComputedStyle(tempEl).color;
      if (opacity >= 1) return computed;
      tempEl.style.color = `color-mix(in srgb, var(${varName}) ${Math.round(opacity * 100)}%, transparent)`;
      return getComputedStyle(tempEl).color;
    };
    const colors = {
      fgHighlight: getColor("--foreground", 0.08),
      fgHover: getColor("--foreground", 0.04),
      mutedBg: getColor("--muted-foreground", 0.15),
    };
    document.body.removeChild(tempEl);
    return colors;
    // Recompute on resize (theme may change with breakpoints); gridWidth is the resize signal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridWidth]);

  // Draw the canvas (cells only, no labels). `range` limits the redraw to a band
  // of rows — used while animating a filter so only the on-screen rows repaint
  // each frame (off-screen rows are settled by a full redraw when it lands).
  const drawCanvas = useCallback((range?: { start: number; end: number }) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, gridWidth * gridHeight)));
    const targetW = Math.floor(gridWidth * dpr);
    const targetH = Math.floor(gridHeight * dpr);
    // Only reset dimensions if they changed (resizing clears canvas)
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const startRow = range ? Math.max(0, range.start) : 0;
    const endRow = range ? Math.min(allDays.length, range.end) : allDays.length;
    if (range) {
      ctx.clearRect(0, startRow * cellStride, gridWidth, (endRow - startRow) * cellStride);
    } else {
      ctx.clearRect(0, 0, gridWidth, gridHeight);
    }

    const { fgHighlight, fgHover, mutedBg } = themeColors;

    const selectedDateKey = selectedDay ? format(selectedDay, "yyyy-MM-dd") : null;
    const hoveredRow = hoveredRowRef.current;

    for (let row = startRow; row < endRow; row++) {
      const day = allDays[row];
      const dateKey = format(day, "yyyy-MM-dd");
      const y = row * cellStride;
      const isSelected = dateKey === selectedDateKey;
      const isHovered = row === hoveredRow;

      // Row highlight
      if (isSelected || isHovered) {
        ctx.fillStyle = isSelected ? fgHighlight : fgHover;
        ctx.fillRect(0, y, gridWidth, cellStride);
      }

      // Cells. Alpha is crossfaded between the previous and current filter so
      // selecting/clearing an activity dims smoothly instead of snapping.
      const fromF = fromFilterRef.current;
      const toF = toFilterRef.current;
      const p = filterProgressRef.current;
      for (let h = 0; h < 24; h++) {
        const key = hourCellKey(dateKey, h);
        const cell = cellMap.get(key);
        const x = h * cellStride;
        const fill = cell ? COLOR_HEX[cell.color] || "#6b7280" : undefined;
        const hasHex = !!fill;
        const activity = cell?.activity;

        const aTo = cellFilterAlpha(hasHex, activity, toF);
        ctx.globalAlpha = p >= 1 ? aTo : lerp(cellFilterAlpha(hasHex, activity, fromF), aTo, p);
        ctx.fillStyle = fill ?? mutedBg;
        roundRect(ctx, x, y, cellSize, cellSize, cellRadius);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }, [allDays, cellMap, selectedDay, gridWidth, gridHeight, cellRadius, cellSize, cellStride, themeColors]);

  // The band of rows currently on screen (+2 buffer), for partial redraws. Read from
  // where the canvas sits in the window, since the page may be what scrolls it.
  const getVisibleRange = useCallback(() => {
    const top = canvasRef.current?.getBoundingClientRect().top ?? 0;
    return { start: Math.floor(-top / cellStride) - 2, end: Math.ceil((window.innerHeight - top) / cellStride) + 2 };
  }, [cellStride]);

  // The whole year holds up the screen for a tenth of a second on a phone. So: what is
  // on screen now, and all of it once the view has come in. Not a few rows a frame:
  // each change to a canvas this tall sends all of it to the screen again.
  const restRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const drawAll = useCallback(() => {
    clearTimeout(restRef.current);
    drawCanvas(getVisibleRange());
    restRef.current = setTimeout(() => drawCanvas(), REST_MS);
  }, [drawCanvas, getVisibleRange]);

  // Redraw when data/dimensions change (filter is animated below).
  useEffect(() => {
    drawAll();
    return () => clearTimeout(restRef.current);
  }, [drawAll]);

  // Animate the filter change: ease `progress` 0→1 over one short rAF loop,
  // redrawing the canvas each frame. One loop over the whole grid is far cheaper
  // than transitioning hundreds of DOM cells, so it stays smooth on mobile.
  useEffect(() => {
    const fromF = toFilterRef.current; // the currently-displayed filter
    toFilterRef.current = activeFilter;
    if (filterRafRef.current) {
      cancelAnimationFrame(filterRafRef.current);
      filterRafRef.current = null;
    }
    // No change (e.g. first mount) or reduced motion → settle instantly.
    if (fromF === activeFilter || reduceMotion) {
      fromFilterRef.current = activeFilter;
      filterProgressRef.current = 1;
      // Else the effect above has it.
      if (fromF !== activeFilter) drawAll();
      return;
    }
    fromFilterRef.current = fromF;
    filterProgressRef.current = 0;
    // Start the clock on the first real frame (not now) — otherwise the first
    // rAF fires ~16–50ms late and, with an eased curve, the opening frame would
    // pop ~20% in instead of starting from the current state.
    let start: number | null = null;
    const tick = (now: number) => {
      if (start === null) start = now;
      const t = Math.min(1, (now - start) / FILTER_ANIM_MS);
      filterProgressRef.current = 1 - Math.pow(1 - t, 3); // easeOutCubic
      if (t < 1) {
        // Only repaint on-screen rows each frame — the heavy part on mobile.
        drawCanvas(getVisibleRange());
        filterRafRef.current = requestAnimationFrame(tick);
      } else {
        filterProgressRef.current = 1;
        fromFilterRef.current = activeFilter;
        filterRafRef.current = null;
        drawAll(); // full redraw settles the off-screen rows too
      }
    };
    filterRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (filterRafRef.current) cancelAnimationFrame(filterRafRef.current);
    };
  }, [activeFilter, reduceMotion, drawCanvas, drawAll, getVisibleRange]);

  // Redraw on hover change without triggering React state churn
  const scheduleHoverRedraw = useCallback(() => {
    if (needsRedrawRef.current) return;
    needsRedrawRef.current = true;
    requestAnimationFrame(() => {
      needsRedrawRef.current = false;
      drawAll();
    });
  }, [drawAll]);

  // Hit detection on canvas (coords relative to canvas, not container)
  const getCell = useCallback((e: React.MouseEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = gridWidth / rect.width;
    const scaleY = gridHeight / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;

    const row = Math.floor(y / cellStride);
    const col = Math.floor(x / cellStride);

    if (row < 0 || row >= allDays.length || col < 0 || col >= 24) return null;
    return { row, col };
  }, [allDays.length, gridWidth, gridHeight, cellStride]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (selectedDay) {
      if (tooltip) {
        setTooltip(null);
      }
      if (hoveredRowRef.current !== null) {
        hoveredRowRef.current = null;
        scheduleHoverRedraw();
      }
      return;
    }

    const hit = getCell(e);
    if (!hit) {
      setTooltip(null);
      if (hoveredRowRef.current !== null) {
        hoveredRowRef.current = null;
        scheduleHoverRedraw();
      }
      return;
    }
    if (hoveredRowRef.current !== hit.row) {
      hoveredRowRef.current = hit.row;
      scheduleHoverRedraw();
    }
    const day = allDays[hit.row];
    const dateKey = format(day, "yyyy-MM-dd");
    const key = hourCellKey(dateKey, hit.col);
    const cell = cellMap.get(key);
    if (cell) {
      const rect = canvasRef.current!.getBoundingClientRect();
      setTooltip({
        text: `${cell.activity} · ${format(day, "MMM d")} ${String(hit.col).padStart(2, "0")}:00`,
        x: e.clientX - rect.left,
        y: e.clientY - rect.top - 28,
      });
    } else {
      setTooltip(null);
    }
  }, [allDays, cellMap, getCell, scheduleHoverRedraw, selectedDay, tooltip]);

  const handleClick = useCallback((e: React.MouseEvent) => {
    const hit = getCell(e);
    if (!hit) return;
    setTooltip(null);
    if (hoveredRowRef.current !== null) {
      hoveredRowRef.current = null;
      scheduleHoverRedraw();
    }
    onDaySelect(allDays[hit.row], e);
  }, [allDays, getCell, onDaySelect, scheduleHoverRedraw]);

  const selectedDateKey = selectedDay ? format(selectedDay, "yyyy-MM-dd") : null;
  // Every other hour where two digits would touch the next two.
  const hourStep = cellStride < 18 ? 2 : 1;
  /** What the pinned hours and days sit on, to hide the cells passing under them. */
  const surface = framed ? "bg-card" : "bg-background";

  return (
    <div className="animate-fade-slide-in" style={{ animationDelay: "40ms" }}>
      <div
        className={cn("relative", framed && "overflow-hidden rounded-[18px] border border-border bg-card")}
        style={{ width: gridMetrics.viewportWidth, height: viewportHeight }}
      >
        <div
          className={cn("relative h-full [touch-action:pan-y]", framed && "overflow-x-hidden overflow-y-auto overscroll-x-none")}
          onMouseLeave={() => { setTooltip(null); hoveredRowRef.current = null; scheduleHoverRedraw(); }}
        >
          <table
            className="table-fixed border-separate border-spacing-0 text-xs leading-none"
            style={{ width: gridMetrics.contentWidth, marginLeft: frameInset }}
          >
            <thead>
              <tr>
                <th className={cn("sticky top-0 z-30 p-0", surface)} style={{ left: frameInset, width: labelColWidth, height: HEADER_HEIGHT }} />
                {HOURS.map((h) => (
                  <th
                    key={h}
                    className={cn("sticky top-0 z-20 p-0 text-left font-medium text-muted-foreground tabular-nums", surface)}
                    style={{ width: cellStride, height: HEADER_HEIGHT }}
                  >
                    {/* Out of the flow and centred on the column, which can be narrower than two digits. */}
                    {h % hourStep === 0 ? <span className="absolute top-1.5 -translate-x-1/2" style={{ left: cellSize / 2 }}>{h}</span> : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {allDays.map((day) => {
                const dateKey = format(day, "yyyy-MM-dd");
                const isFirstOfMonth = day.getDate() === 1;
                const isSelected = dateKey === selectedDateKey;
                return (
                  <tr key={dateKey} style={{ height: cellStride }}>
                    <td
                      className={cn(
                        "sticky py-0 pr-1.5 pl-0 text-right whitespace-nowrap tabular-nums",
                        surface,
                        isFirstOfMonth ? "z-20 font-bold text-foreground" : "z-10 text-muted-foreground",
                        isSelected && "font-bold text-foreground"
                      )}
                      // Never taller than its row, which would push the days off the cells beside them.
                      style={{ left: frameInset, width: labelColWidth, lineHeight: `${Math.min(12, cellStride)}px`, ...(isFirstOfMonth && { top: HEADER_HEIGHT }) }}
                    >
                      {isFirstOfMonth ? MONTH_NAMES[getMonth(day)] : day.getDate()}
                    </td>
                    <td colSpan={24} className="p-0 h-0" />
                  </tr>
                );
              })}
            </tbody>
          </table>

          {highlightPins.length > 0 ? (
            <YearHighlightPins pins={highlightPins} axis="x" onSelect={onPinSelect} />
          ) : null}

          {/* Canvas overlaid on cell area */}
          <canvas
            ref={canvasRef}
            role="img"
            aria-label="Every hour of the year by activity"
            className="absolute cursor-pointer"
            style={{ top: HEADER_HEIGHT, left: frameInset + labelColWidth, width: gridWidth, height: gridHeight }}
            onMouseMove={handleMouseMove}
            onClick={handleClick}
          />
        </div>

        {/* Tooltip */}
        {tooltip && (
          <div
            className="absolute pointer-events-none rounded-lg border border-border bg-popover px-2 py-1 text-xs text-foreground shadow-md whitespace-nowrap z-50"
            style={{ left: frameInset + labelColWidth + tooltip.x, top: HEADER_HEIGHT + tooltip.y, transform: "translateX(-50%)" }}
          >
            {tooltip.text}
          </div>
        )}
      </div>
    </div>
  );
}

/** Draw a rounded rectangle path */
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
