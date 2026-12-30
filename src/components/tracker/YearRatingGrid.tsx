"use client";

import { useCachedQuery } from "@/hooks/use-cached-query";
import { AnimatePresence } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMounted } from "@/hooks/use-mounted";
import {
  format,
  startOfYear,
  endOfYear,
  eachDayOfInterval,
  startOfMonth,
  endOfMonth,
  getDay,
  isToday,
} from "date-fns";
import { cn } from "@/lib/shared/utils";
import { DailyRating, TimeLog, ActivityType } from "@/lib/powersync/AppSchema";
import { itemColor } from "@/lib/shared/item-colors";
import { ACTIVITY_CELL_CLASSES } from "@/lib/tracker/activities";
import { moodByValue, moodDotClass, moodRange, type Mood } from "@/lib/tracker/moods";
import { localDateKey, localDayFromKey } from "@/lib/tracker/day-keys";
import { summarizeDay } from "@/lib/tracker/day-summary";
import { computeMoodYearInsights } from "@/lib/tracker/year-insights";
import { MoodYearInsights } from "@/components/tracker/year-insights";
import { EmptyState } from "@/components/shell/EmptyState";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { COLOR_HEX } from "./widgets/types";
import { FilterPill } from "./FilterPill";
import { YearRatingGridSkeleton } from "./YearGridSkeletons";
import { DayPopover } from "./DayPopover";
import { YearHighlightPins, type YearPin } from "./YearHighlightPins";
import { HighlightDialog } from "@/components/day/HighlightDialog";
import { summarizeDayHighlights, type Highlight } from "@/lib/highlights/highlights";
import { YearViewControls } from "./YearViewControls";
import { useHighlightDays } from "@/hooks/use-highlights";
import { useAllTags } from "@/hooks/use-tags";
import { tagColors } from "@/lib/tasks/colors";

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Whether two spacer maps are the same heights — the guard against a loop. */
function sameSpacers(a: Record<number, number>, b: Record<number, number>): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[Number(key)] === b[Number(key)]);
}

/** Whether a re-measure moved anything — the guard against a re-render loop. */
function sameAnchors(a: readonly YearPin[], b: readonly YearPin[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (pin, index) =>
        pin.id === b[index].id &&
        pin.anchorX === b[index].anchorX &&
        pin.anchorY === b[index].anchorY &&
        pin.group === b[index].group &&
        pin.laneArea?.left === b[index].laneArea?.left &&
        pin.laneArea?.width === b[index].laneArea?.width &&
        pin.laneArea?.top === b[index].laneArea?.top &&
        pin.laneArea?.bottom === b[index].laneArea?.bottom &&
        pin.label === b[index].label &&
        pin.tagColors.join() === b[index].tagColors.join(),
    )
  );
}

const DAY_LABELS = ["M", "T", "W", "T", "F", "S", "S"];
const YEAR_VIEW_SHELL_CLASS = "w-full";

interface YearRatingGridProps {
  year: number;
  onDayClick?: (date: Date) => void;
  headerLeft?: React.ReactNode;
  moods: Mood[];
  optimisticRatings?: Map<string, { score: number | null }>;
  optimisticTimeLogs?: Map<string, { activityName: string | null }>;
  /**
   * Whether this view is the one on screen. A hidden view stays mounted (the
   * workspace keeps each tab alive so returning to it is instant), but its
   * floating Insights button is portalled to <body>, where the wrapper's
   * `hidden` can't reach it — so it has to be told.
   */
  active?: boolean;
}

export function YearRatingGrid({ year, onDayClick, headerLeft, moods, optimisticRatings: unsavedRatings, optimisticTimeLogs: unsavedLogs, active = true }: YearRatingGridProps) {
  // None given and none there are the same, so showing the view again works nothing out anew.
  const optimisticRatings = unsavedRatings?.size ? unsavedRatings : undefined;
  const optimisticTimeLogs = unsavedLogs?.size ? unsavedLogs : undefined;
  const range = moodRange(moods);
  const cellBgClass = (score: number | null | undefined): string | null => {
    const mood = moodByValue(moods, score);
    return mood ? itemColor(mood.color).dot : null;
  };
  const [activeFilter, setActiveFilter] = useState<number | null>(null);
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [popoverPos, setPopoverPos] = useState<{ x: number; y: number } | null>(null);
  const [insightsOpen, setInsightsOpen] = useState(false);
  // Portal the mobile FAB to <body> so it's fixed to the viewport (not the
  // scrolling/animated view container) and lines up with the app-switcher FAB.
  const mounted = useMounted();
  const popoverRef = useRef<HTMLDivElement>(null);
  // Pins are measured, not calculated: a handful of marked days are located in the
  // DOM after layout, which is exact whatever the card width does.
  const pinsLayerRef = useRef<HTMLDivElement>(null);
  const [editingEvent, setEditingEvent] = useState<Highlight | null>(null);

  const yearStart = format(startOfYear(new Date(year, 0, 1)), "yyyy-MM-dd");
  const yearEnd = format(endOfYear(new Date(year, 0, 1)), "yyyy-MM-dd");

  const { data: ratings, isLoading } = useCachedQuery<DailyRating & { id: string }>(
    "SELECT rating_date, score FROM daily_ratings WHERE rating_date >= ? AND rating_date <= ?",
    [yearStart, yearEnd]
  );

  // Activity data for day popover breakdown
  const { data: logs } = useCachedQuery<TimeLog & { id: string }>(
    `SELECT activity_name, start_timestamp FROM time_logs
     WHERE start_timestamp >= ? AND start_timestamp <= ?
     ORDER BY start_timestamp ASC`,
    [`${yearStart}T00:00:00+00:00`, `${yearEnd}T23:59:59+00:00`]
  );

  const { data: activityTypes } = useCachedQuery<ActivityType & { id: string }>(
    "SELECT name, color FROM activity_types"
  );

  const activityColorMap = useMemo(
    () => new Map(activityTypes.map((a) => [a.name, a.color ?? "teal"])),
    [activityTypes]
  );

  const ratingMap = useMemo(
    () => {
      const map = new Map(ratings.map((r) => [r.rating_date, r.score]));

      optimisticRatings?.forEach((change, dateStr) => {
        if (dateStr.slice(0, 4) !== String(year)) return;

        if (change.score === null) {
          map.delete(dateStr);
          return;
        }

        map.set(dateStr, change.score);
      });

      return map;
    },
    [optimisticRatings, ratings, year]
  );

  // Year mood rollups for the Insights dialog (future ratings excluded).
  const moodInsights = useMemo(() => {
    const clean = new Map<string, number>();
    for (const [date, score] of ratingMap) {
      if (date != null && score != null) clean.set(date, score);
    }
    return computeMoodYearInsights({ ratingMap: clean, moods, year, now: new Date() });
  }, [ratingMap, moods, year]);

  const activityCellMap = useMemo(() => {
    const map = new Map<string, { activity: string; hex: string }>();

    for (const log of logs) {
      const ts = new Date(log.start_timestamp!);
      const dateKey = ts.toISOString().slice(0, 10);
      const hourKey = String(ts.getUTCHours()).padStart(2, "0");
      const name = log.activity_name ?? "Unknown";
      const colorKey = activityColorMap.get(name) ?? "teal";
      map.set(`${dateKey}|${hourKey}`, { activity: name, hex: COLOR_HEX[colorKey] || "#6b7280" });
    }

    optimisticTimeLogs?.forEach((change, cellKey) => {
      const [dateKey] = cellKey.split("|");
      if (dateKey.slice(0, 4) !== String(year)) return;

      if (change.activityName === null) {
        map.delete(cellKey);
        return;
      }

      const colorKey = activityColorMap.get(change.activityName) ?? "teal";
      map.set(cellKey, {
        activity: change.activityName,
        hex: COLOR_HEX[colorKey] || "#6b7280",
      });
    });

    return map;
  }, [activityColorMap, logs, optimisticTimeLogs, year]);

  // Highlights for this year: a `Set.has` per cell in the loop below, and the
  // day's events for the popover.
  const { events: highlightList, byDay: highlightsByDay } = useHighlightDays(year);
  const highlightCount = highlightList.length;
  const { tags: allTags } = useAllTags();

  const [pinsOpen, setPinsOpen] = useState(false);

  // Each marked day's anchor: the point on its cell that the pin's leader starts
  // from. Read from the DOM in a layout pass — the day columns stretch with the
  // card, so arithmetic would be a guess — and re-read when the card resizes.
  const [pinAnchors, setPinAnchors] = useState<YearPin[]>([]);
  // Extra height per month card, so a tall pin stack grows its card instead of
  // spilling onto the next month's header.
  const [pinSpacers, setPinSpacers] = useState<Record<number, number>>({});

  // Off means nothing to draw; the anchors and the space the pins needed are
  // otherwise kept until the next opening re-measures them. Rendering the
  // spacers only while the pins are shown is what returns the cards to their
  // normal height the moment the toggle goes off.
  const anchors = pinsOpen ? pinAnchors : [];
  const spacers = pinsOpen ? pinSpacers : {};

  useLayoutEffect(() => {
    const layer = pinsLayerRef.current;
    if (!pinsOpen || !layer) return;

    const measure = () => {
      const base = layer.getBoundingClientRect();
      const next = [...highlightsByDay].flatMap(([at, highlights]) => {
        const cell = layer.querySelector<HTMLElement>(`[data-date="${at}"]`);
        if (!cell) return [];
        const rect = cell.getBoundingClientRect();
        const summary = summarizeDayHighlights(highlights);
        // The month card the date lives in — its inner width is the band the
        // pins lay themselves out across, two lanes where there is room.
        const card = cell.closest<HTMLElement>("[data-month-card]");
        const header = card?.querySelector<HTMLElement>("[data-month-header]");
        const daysBlock = card?.querySelector<HTMLElement>("[data-month-days]");
        const cardRect = card?.getBoundingClientRect();
        const headerRect = header?.getBoundingClientRect();
        const daysRect = daysBlock?.getBoundingClientRect();
        // The card's padding is fair game — a lane may sit in it — but the header
        // is not: a pin starting above it covers the month's own name.
        const inset = 2;
        return [{
          id: at,
          group: card?.dataset.monthCard ?? at.slice(0, 7),
          laneArea: cardRect
            ? {
                left: cardRect.left - base.left + inset,
                width: cardRect.width - inset * 2,
                top: headerRect ? headerRect.bottom - base.top + 2 : cardRect.top - base.top,
                bottom: daysRect ? daysRect.bottom - base.top : undefined,
              }
            : undefined,
          anchorX: rect.left - base.left + rect.width / 2,
          anchorY: rect.top - base.top,
          label: summary.label,
          emoji: summary.emoji,
          tagColors: tagColors(summary.tagIds, allTags),
          eventIds: summary.eventIds,
          extra: summary.eventIds.length > 1 ? summary.eventIds.length - 1 : 0,
        }];
      });
      setPinAnchors((current) => (sameAnchors(current, next) ? current : next));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(layer);
    return () => observer.disconnect();
  }, [pinsOpen, highlightsByDay, year, allTags]);

  const handlePinLayout = useCallback((spacers: Record<string, number>) => {
    // Keyed by month index for the render below; `""` (no group) has no card.
    const next: Record<number, number> = {};
    for (const [group, height] of Object.entries(spacers)) {
      const index = Number(group);
      if (Number.isFinite(index) && height > 0) next[index] = height;
    }
    setPinSpacers((current) => (sameSpacers(current, next) ? current : next));
  }, []);

  const months = useMemo(() => {
    return Array.from({ length: 12 }, (_, m) => {
      const monthDate = new Date(year, m, 1);
      const start = startOfMonth(monthDate);
      const end = endOfMonth(monthDate);
      const days = eachDayOfInterval({ start, end });
      let ratedCount = 0;
      let totalScore = 0;
      for (const day of days) {
        const score = ratingMap.get(format(day, "yyyy-MM-dd"));
        if (score) {
          ratedCount++;
          totalScore += score;
        }
      }
      const avg = ratedCount > 0 ? totalScore / ratedCount : 0;
      return { month: m, days, ratedCount, avg };
    });
  }, [year, ratingMap]);

  // Day summary for popover
  const dayInfo = useMemo(() => {
    if (!selectedDay) return null;
    const dateStr = localDateKey(selectedDay);
    const summary = summarizeDay(dateStr, (hourKey) => activityCellMap.get(hourKey));
    return { ...summary, dateStr, score: ratingMap.get(dateStr) ?? null };
  }, [activityCellMap, ratingMap, selectedDay]);

  // Close popover on click outside
  useEffect(() => {
    if (!selectedDay) return;
    const handler = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        const target = e.target as HTMLElement;
        if (target.closest(".mood-cell")) return;
        setSelectedDay(null);
        setPopoverPos(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [selectedDay]);

  if (isLoading) {
    return (
      <div className={YEAR_VIEW_SHELL_CLASS}>
        <YearRatingGridSkeleton headerLeft={headerLeft} />
      </div>
    );
  }

  if (ratingMap.size === 0) {
    return (
      <div className={cn(YEAR_VIEW_SHELL_CLASS, "space-y-4")}>
        {headerLeft ? <div className="flex">{headerLeft}</div> : null}
        <EmptyState>No days rated in {year}.</EmptyState>
      </div>
    );
  }

  return (
    <div className={cn(YEAR_VIEW_SHELL_CLASS, "space-y-4")}>
      {/* The year and the moods. On a phone they scroll as one row; picking a mood
          dims every other day. */}
      <div className="flex items-start gap-2 [touch-action:pan-x_pan-y] max-sm:-mx-3 max-sm:overflow-x-auto max-sm:overscroll-x-contain max-sm:px-3 sm:flex-wrap">
        {headerLeft}
        {moods.map((mood) => (
          <FilterPill
            key={mood.id}
            label={mood.label}
            dotClass={moodDotClass(mood)}
            fillClass={ACTIVITY_CELL_CLASSES[mood.color] ?? ACTIVITY_CELL_CLASSES.slate}
            active={activeFilter === mood.value}
            onClick={() => setActiveFilter(activeFilter === mood.value ? null : mood.value)}
          />
        ))}
        <div className="sm:ml-auto">
          <YearViewControls
            pinCount={highlightCount}
            pinsOpen={pinsOpen}
            onTogglePins={() => setPinsOpen((open) => !open)}
            onOpenInsights={() => setInsightsOpen(true)}
            mounted={mounted}
            active={active}
          />
        </div>
      </div>

      <HighlightDialog
        open={editingEvent !== null}
        onOpenChange={(next) => {
          if (!next) setEditingEvent(null);
        }}
        date={localDayFromKey(editingEvent?.at ?? localDateKey(new Date()))}
        event={editingEvent}
      />

      <Dialog open={insightsOpen && active} onOpenChange={setInsightsOpen}>
        <DialogContent className="grid max-h-[85vh] grid-rows-[auto_minmax(0,1fr)]">
          <DialogTitle dot={false}>Mood in {year}</DialogTitle>
          <div className="min-h-0">
            <MoodYearInsights insights={moodInsights} moods={moods} fill />
          </div>
        </DialogContent>
      </Dialog>

      {/* CSS for animations + filter */}
      <style>{`
        @keyframes cardIn {
          from { opacity: 0; transform: translateY(8px) scale(0.97); }
          to { opacity: 1; transform: none; }
        }
        .mood-cell {
          transition: transform 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
        }
        .mood-cell:hover {
          transform: scale(1.6);
          z-index: 10;
          box-shadow: 0 0 0 2px var(--background), 0 0 0 3px var(--foreground);
        }
        ${activeFilter ? `
        .mood-grid .mood-cell:not([data-score="${activeFilter}"]) {
          opacity: 0.15 !important;
          transform: scale(0.85);
        }
        ` : ""}
      `}</style>

      {/* Day popover */}
      <AnimatePresence>
        {dayInfo && selectedDay && popoverPos && (
        <DayPopover
          ref={popoverRef}
          day={selectedDay}
          position={popoverPos}
          activities={dayInfo.activities}
          totalHours={dayInfo.totalHours}
          onClose={() => { setSelectedDay(null); setPopoverPos(null); }}
          onEditDay={() => { onDayClick?.(selectedDay); setSelectedDay(null); setPopoverPos(null); }}
          highlights={highlightsByDay.get(localDateKey(selectedDay))}
          header={
            dayInfo.score ? (
              <div className="flex items-center gap-2">
                <span className={cn("size-3.5 rounded-full", moodDotClass(moodByValue(moods, dayInfo.score)))} />
                <span className="text-sm font-medium text-foreground">
                  {moodByValue(moods, dayInfo.score)?.label ?? "—"}
                </span>
                <span className="text-xs text-muted-foreground">({dayInfo.score}/{range.max})</span>
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">No rating</span>
            )
          }
        />
        )}
      </AnimatePresence>

      {/* Month cards. The pins overlay measures against this wrapper, so it is
          the containing block for the whole year's pins. */}
      <div ref={pinsLayerRef} className="relative">
        <div className="mood-grid grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {months.map(({ month, days, ratedCount, avg }) => (
            <div
              key={month}
              data-month-card={month}
              className="rounded-[18px] border border-border bg-card px-[11px] pt-3 pb-2.5 sm:p-4 animate-[cardIn_0.3s_ease-out_both]"
              style={{ animationDelay: `${month * 40}ms` }}
            >
              {/* Month header with stats */}
              <div data-month-header className="flex items-center justify-between gap-2 mb-2.5">
                <h3 className="font-heading text-base leading-none font-bold text-foreground">{MONTH_NAMES[month]}</h3>
                {ratedCount > 0 && (
                  <span className="text-xs leading-none text-muted-foreground tabular-nums whitespace-nowrap">
                    {avg.toFixed(1)} · {ratedCount}d
                  </span>
                )}
              </div>

              {/* Day-of-week labels */}
              <div className="grid grid-cols-7 gap-1 mb-1">
                {DAY_LABELS.map((d, i) => (
                  <div key={i} className="text-xs leading-4 text-muted-foreground text-center">
                    {d}
                  </div>
                ))}
              </div>

              {/* Calendar grid - circles; the pins overlay covers the whole year */}
              <div data-month-days className="grid grid-cols-7 gap-1">
                {Array.from({ length: (getDay(days[0]) + 6) % 7 }, (_, i) => (
                  <div key={`pad-${i}`} className="size-[17px] mx-auto lg:size-6" />
                ))}
                {days.map((day) => {
                  const dateStr = format(day, "yyyy-MM-dd");
                  const score = ratingMap.get(dateStr);
                  const bgClass = cellBgClass(score);
                  const today = isToday(day);
                  const isSelected = selectedDay && format(selectedDay, "yyyy-MM-dd") === dateStr;
                  const dayEvents = highlightsByDay.get(dateStr);

                  return (
                    <button
                      key={dateStr}
                      data-date={dateStr}
                      data-score={score || undefined}
                      onClick={(e) => {
                        if (isSelected) {
                          setSelectedDay(null);
                          setPopoverPos(null);
                        } else {
                          setSelectedDay(day);
                          const x = Math.min(e.clientX + 8, window.innerWidth - 248);
                          const y = Math.min(e.clientY - 20, window.innerHeight - 200);
                          setPopoverPos({ x: Math.max(8, x), y: Math.max(8, y) });
                        }
                      }}
                      className={cn(
                        "mood-cell relative mx-auto size-[17px] rounded-full outline-none after:absolute after:-inset-0.5 focus-visible:ring-2 focus-visible:ring-foreground lg:size-6",
                        bgClass || "bg-accent",
                        today && "ring-2 ring-foreground ring-offset-2 ring-offset-card",
                        isSelected && "ring-2 ring-foreground"
                      )}
                      title={[
                        score
                          ? `${format(day, "MMM d")}: ${score}/${range.max} (${moodByValue(moods, score)?.label ?? "—"})`
                          : format(day, "MMM d"),
                        ...(dayEvents ?? []).map((event) => `Highlight: ${event.title}`),
                      ].join(" · ")}
                    />
                  );
                })}
              </div>

              {/* Pins are drawn over the card, so a month whose stack is taller
                  than its days reserves the difference here — otherwise the last
                  pin lands on the next month's name. */}
              {spacers[month] ? <div aria-hidden style={{ height: spacers[month] }} /> : null}
            </div>
          ))}
        </div>

        {pinsOpen ? (
          <YearHighlightPins
            pins={anchors}
            onLayout={handlePinLayout}
            onSelect={(id) => setEditingEvent(highlightList.find((event) => event.id === id) ?? null)}
          />
        ) : null}
      </div>
    </div>
  );
}
