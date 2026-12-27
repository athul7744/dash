"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import Link from "next/link";
import { format } from "date-fns";

import { TagColorMark } from "@/components/tags/TagColorMark";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { useHighlightsForDays } from "@/hooks/use-highlights";
import { useHourPainting } from "@/hooks/use-hour-painting";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useAllTags } from "@/hooks/use-tags";
import { summarizeDayHighlights } from "@/lib/highlights/highlights";
import { cn } from "@/lib/shared/utils";
import { tagColors } from "@/lib/tasks/colors";
import { ACTIVITY_CELL_CLASSES } from "@/lib/tracker/activities";
import { hourCellKey, localDateKey } from "@/lib/tracker/day-keys";
import { joinHours, type HourSlot } from "@/lib/tracker/hour-runs";
import { moodByValue, moodDotClass, type Mood } from "@/lib/tracker/moods";

export interface GridCell {
  /** PowerSync row id, if a log exists for this cell */
  id?: string;
  activityName?: string;
}

/** Map key: "YYYY-MM-DD|HH" */
export type GridData = Map<string, GridCell>;

interface TimeGridProps {
  /** The days to show, in order. */
  days: Date[];
  data: GridData;
  /** Map from activity name → color key */
  colorMap: Record<string, string>;
  /** The picked-up brush: an activity, `ERASER_BRUSH`, or null when none is. */
  brush: string | null;
  /** Fill one hour with an activity, or clear it with null. */
  onPaint: (day: Date, hour: number, existing: GridCell | undefined, activity: string | null) => void;
  /** Map from "YYYY-MM-DD" → mood value */
  ratings?: Map<string, number>;
  onRate?: (dateStr: string, score: number) => void;
  /** The user's configured mood scale (worst→best). */
  moods: Mood[];
}

/** Hatching for an hour with nothing in it, on a ground just off the page's. */
export const EMPTY_HOUR_CLASS = "hatch bg-muted/40 text-muted-foreground [--hatch:color-mix(in_oklab,var(--foreground)_18%,transparent)]";

type Layout = "week-columns" | "day-rows" | "day-strips";

/** Where an arrow key goes from an hour, as [days, hours], in each layout. */
const ARROW_STEPS: Record<Layout, Record<string, [number, number]>> = {
  "week-columns": { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] },
  "day-rows": { ArrowUp: [0, -6], ArrowDown: [0, 6], ArrowLeft: [0, -1], ArrowRight: [0, 1] },
  "day-strips": { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] },
};

const hourLabel = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

/**
 * The hours of any number of days, wherever the app shows them. How many days there
 * are and how wide the screen is decide the layout:
 *
 * - several days on a phone: days across, hours down. One day is wide, labelled and
 *   paintable; the rest are slim, and scrolling over them scrolls the page.
 * - one day on a phone: six hours to a row.
 * - `sm` and wider: days down, hours across.
 *
 * Neighbouring hours of one activity join into a single block, labelled once.
 */
export function TimeGrid({ days, data, colorMap, brush, onPaint, ratings, onRate, moods }: TimeGridProps) {
  const isPhone = useMediaQuery("(max-width: 639px)");
  const layout: Layout = !isPhone ? "day-strips" : days.length > 1 ? "week-columns" : "day-rows";

  const dayKeys = useMemo(() => days.map((day) => localDateKey(day)), [days]);
  // The week's highlights, for the mark beside each day's name: one pass over the
  // registry answers every day.
  const eventsByDay = useHighlightsForDays(dayKeys);
  const { tags: allTags } = useAllTags();

  const now = new Date();
  const todayKey = localDateKey(now);

  // The hour the keyboard is on, and with it the wide day on a phone. A key that is
  // not in view (the week changed) falls back to today, then to the first day.
  const [cursor, setCursor] = useState<{ dayKey: string | null; hour: number }>({ dayKey: null, hour: now.getHours() });
  const activeKey = cursor.dayKey && dayKeys.includes(cursor.dayKey) ? cursor.dayKey : dayKeys.includes(todayKey) ? todayKey : dayKeys[0];

  const rootRef = useRef<HTMLDivElement>(null);
  // What to focus once the render that widens or moves has landed.
  const focusNextRef = useRef<"hour" | "day" | null>(null);
  useEffect(() => {
    const target = focusNextRef.current;
    if (!target) return;
    focusNextRef.current = null;
    const column = rootRef.current?.querySelector(`[data-day="${activeKey}"]`);
    column?.querySelector<HTMLElement>(target === "hour" ? `[data-hour="${cursor.hour}"]` : "a")?.focus();
  }, [activeKey, cursor]);

  const bindHours = useHourPainting({
    brush,
    activityAt: (day, hour) => data.get(hourCellKey(localDateKey(day), hour))?.activityName,
    onPaint: (day, hour, ink) => onPaint(day, hour, data.get(hourCellKey(localDateKey(day), hour)), ink),
  });

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const cell = (event.target as HTMLElement).closest<HTMLElement>("[data-hour]");
    if (!cell) return;
    const hour = Number(cell.dataset.hour);
    let dayIndex = dayKeys.indexOf(activeKey);
    let nextHour = hour;
    const step = ARROW_STEPS[layout][event.key];
    if (step) {
      dayIndex += step[0];
      nextHour += step[1];
    } else if (event.key === "Home") nextHour = 0;
    else if (event.key === "End") nextHour = 23;
    else return;

    event.preventDefault();
    if (dayIndex < 0 || dayIndex >= days.length || nextHour < 0 || nextHour > 23) return;
    focusNextRef.current = "hour";
    setCursor({ dayKey: dayKeys[dayIndex], hour: nextHour });
  };

  const entries = days.map((day, index) => {
    const dayKey = dayKeys[index];
    const events = eventsByDay.get(dayKey);
    return {
      day,
      dayKey,
      isToday: dayKey === todayKey,
      isActive: dayKey === activeKey,
      mood: moodByValue(moods, ratings?.get(dayKey)),
      score: ratings?.get(dayKey) ?? null,
      markColors: events ? tagColors(summarizeDayHighlights(events).tagIds, allTags) : [],
      slots: joinHours((hour) => data.get(hourCellKey(dayKey, hour))?.activityName, layout === "day-rows" ? 6 : 24),
    };
  });

  const fillOf = (activity: string | null) =>
    activity ? (ACTIVITY_CELL_CLASSES[colorMap[activity]] ?? ACTIVITY_CELL_CLASSES.slate) : EMPTY_HOUR_CLASS;

  /** What every paintable hour shares, whichever way it is drawn. */
  const hourProps = (dayKey: string, day: Date, slot: HourSlot) => ({
    type: "button" as const,
    "data-hour": slot.hour,
    tabIndex: dayKey === activeKey && slot.hour === cursor.hour ? 0 : -1,
    onFocus: () => setCursor({ dayKey, hour: slot.hour }),
    "aria-label": `${hourLabel(slot.hour)}, ${slot.activity ?? "empty"}`,
    title: slot.activity
      ? `${slot.activity} – ${hourLabel(slot.hour)}`
      : `${format(day, "EEE")} ${hourLabel(slot.hour)} (empty)`,
  });

  const groupLabel = (day: Date) => format(day, "EEEE d MMMM");
  const focusRing = "outline-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-foreground";

  if (layout === "day-rows") {
    return (
      <div ref={rootRef} onKeyDown={handleKeyDown}>
        {entries.map(({ day, dayKey, slots }) => (
          <div
            key={dayKey}
            data-day={dayKey}
            role="group"
            aria-label={`Hours of ${groupLabel(day)}`}
            {...bindHours(day, { perRow: 6 })}
            className={cn("grid grid-cols-6 gap-y-1 select-none", brush && "touch-none")}
          >
            {slots.map((slot) => (
              <button
                key={slot.hour}
                {...hourProps(dayKey, day, slot)}
                className={cn(
                  "relative flex h-12 flex-col items-start gap-1 border-l pt-1.5 pl-1.5 text-xs leading-none",
                  slot.startsRun ? "z-[1] rounded-l-[9px] border-transparent bg-clip-padding" : slot.activity ? "border-foreground/10" : "border-transparent",
                  slot.endsRun && "rounded-r-[9px]",
                  fillOf(slot.activity),
                  focusRing,
                )}
              >
                <span className="tabular-nums">{slot.hour}</span>
                {slot.activity && slot.startsRun ? (
                  <span
                    className="absolute top-[21px] left-1.5 truncate py-px font-semibold tracking-tight"
                    style={{ maxWidth: `calc(${slot.length * 100}% - 8px)` }}
                  >
                    {slot.activity}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        ))}
      </div>
    );
  }

  if (layout === "week-columns") {
    return (
      <div key={dayKeys[0]} ref={rootRef} onKeyDown={handleKeyDown} className="flex animate-fade-slide-in gap-[3px]">
        <div aria-hidden className="w-[22px] shrink-0 pt-[88px] text-xs leading-[14px] text-muted-foreground tabular-nums">
          {[0, 3, 6, 9, 12, 15, 18, 21].map((hour) => (
            <div key={hour} className="h-[63px]">{hour}</div>
          ))}
        </div>
        {entries.map(({ day, dayKey, isActive, mood, score, markColors, slots }) => {
          const mark = <TagColorMark colors={markColors} size={8} />;
          if (!isActive) {
            const widen = () => setCursor((current) => ({ ...current, dayKey }));
            return (
              <div key={dayKey} data-day={dayKey} className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => {
                    focusNextRef.current = "day";
                    widen();
                  }}
                  aria-label={`Show ${groupLabel(day)}${mood ? `, mood ${mood.label}` : ""}`}
                  className="relative mb-1.5 flex h-[82px] w-full flex-col items-center justify-center gap-1.5 rounded-[14px] bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="text-xs font-bold">{format(day, "EEEEE")}</span>
                  <span className="font-serif text-[22px] leading-none font-medium">{format(day, "d")}</span>
                  {ratings ? <MoodDot mood={mood} /> : null}
                  {markColors.length > 0 ? <span className="absolute top-1.5 right-1.5 flex">{mark}</span> : null}
                </button>
                {/* The header above says and does the same, so this is for the thumb only. */}
                <div aria-hidden onClick={widen} className="cursor-pointer">
                  {slots.map((slot) => (
                    <div
                      key={slot.hour}
                      className={cn(
                        "h-[21px] border-t",
                        slot.startsRun ? "rounded-t-[7px] border-transparent bg-clip-padding" : slot.activity ? "border-foreground/7" : "border-transparent",
                        slot.endsRun && "rounded-b-[7px]",
                        fillOf(slot.activity),
                      )}
                    />
                  ))}
                </div>
              </div>
            );
          }

          return (
            <div key={dayKey} data-day={dayKey} className="w-[122px] shrink-0">
              <div className="mb-1.5 flex h-[82px] flex-col rounded-[14px] bg-app text-on-app">
                <DayLink
                  day={day}
                  className={cn(
                    "flex h-[53px] shrink-0 flex-col items-center gap-1.5 rounded-[14px] pt-[9px] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-on-app",
                    !ratings && "h-full justify-center pt-0",
                  )}
                >
                  <span className="flex items-center gap-1.5 text-xs font-bold">
                    {format(day, "EEE")}
                    {mark}
                  </span>
                  <span className="font-serif text-[22px] leading-none font-medium">{format(day, "d")}</span>
                </DayLink>
                {ratings ? (
                  <MoodSelect day={day} mood={mood} score={score} moods={moods} onRate={onRate} onAccent className="w-full items-start pt-1.5 max-sm:data-[size=default]:h-[29px]" />
                ) : null}
              </div>
              {/* With a brush in hand a drag here paints; without one it scrolls. */}
              <div
                role="group"
                aria-label={`Hours of ${groupLabel(day)}`}
                {...bindHours(day, { perRow: 1 })}
                className={cn("select-none", brush && "touch-none")}
              >
                {slots.map((slot) => (
                  <button
                    key={slot.hour}
                    {...hourProps(dayKey, day, slot)}
                    className={cn(
                      "relative flex h-[21px] w-full items-center gap-1.5 border-t px-[9px] text-left text-[13px] leading-none font-semibold",
                      slot.startsRun ? "rounded-t-[7px] border-transparent bg-clip-padding" : slot.activity ? "border-foreground/7" : "border-transparent",
                      slot.endsRun && "rounded-b-[7px]",
                      fillOf(slot.activity),
                      focusRing,
                    )}
                  >
                    {slot.activity && slot.startsRun ? (
                      <>
                        <span className="min-w-0 flex-1 truncate py-px">{slot.activity}</span>
                        {slot.length > 1 ? <span className="text-xs font-medium tabular-nums">{slot.length}h</span> : null}
                      </>
                    ) : null}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div key={dayKeys[0]} ref={rootRef} onKeyDown={handleKeyDown} className="animate-fade-slide-in">
      <div aria-hidden className="mb-1.5 ml-[138px] flex text-xs text-muted-foreground tabular-nums">
        {Array.from({ length: 24 }, (_, hour) => (
          // Narrower than `lg`, every second number is dropped so none touch.
          <span key={hour} className={cn("min-w-0 flex-1 pl-[3px]", hour % 2 === 1 && "max-lg:invisible")}>{hour}</span>
        ))}
      </div>
      <div className="space-y-1">
        {entries.map(({ day, dayKey, isToday, mood, score, markColors, slots }) => (
          <div key={dayKey} data-day={dayKey} className="flex items-center gap-2.5">
            <div className={cn("flex h-[42px] w-32 shrink-0 items-center rounded-xl", isToday ? "bg-app text-on-app" : "bg-card")}>
              {ratings ? (
                <MoodSelect day={day} mood={mood} score={score} moods={moods} onRate={onRate} onAccent={isToday} className="w-[38px] data-[size=default]:h-full" />
              ) : null}
              {/* The rest of the tile is the way into the day, not just its words. */}
              <DayLink
                day={day}
                className={cn(
                  "flex h-full min-w-0 flex-1 items-center gap-2 rounded-xl pr-2 font-serif text-[17px] leading-none font-medium outline-none hover:underline hover:underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring",
                  !ratings && "pl-3",
                )}
              >
                <span className="min-w-0 truncate">{format(day, "EEE d")}</span>
                <TagColorMark colors={markColors} size={9} />
              </DayLink>
            </div>
            {/* Hours run across, so a sideways drag paints and an up-down one scrolls. */}
            <div
              role="group"
              aria-label={`Hours of ${groupLabel(day)}`}
              {...bindHours(day, { perRow: 24, holdTouch: true })}
              className={cn("flex min-w-0 flex-1 select-none", brush && "cursor-crosshair [touch-action:pan-y]")}
            >
              {slots.map((slot) => (
                <button
                  key={slot.hour}
                  {...hourProps(dayKey, day, slot)}
                  className={cn(
                    "relative h-[42px] min-w-0 flex-1 cursor-[inherit] border-l text-[13px] leading-none font-semibold",
                    slot.startsRun ? "z-[1] rounded-l-[7px] border-transparent bg-clip-padding" : slot.activity ? "border-black/20" : "border-transparent",
                    slot.endsRun && "rounded-r-[7px]",
                    fillOf(slot.activity),
                    brush && "hover:brightness-110",
                    focusRing,
                  )}
                >
                  {slot.activity && slot.startsRun ? <FittedLabel hours={slot.length}>{slot.activity}</FittedLabel> : null}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * A block's name along its whole width, or nothing: when the name is wider than the
 * block it wraps below the zero-width strut and the box cuts it off, so a short
 * block shows its colour rather than half a word.
 */
function FittedLabel({ hours, children }: { hours: number; children: string }) {
  return (
    <span
      className="pointer-events-none absolute top-1/2 left-1.5 flex h-[1.3em] -translate-y-1/2 flex-wrap overflow-hidden leading-[1.3]"
      style={{ width: `calc(${hours * 100}% - 10px)` }}
    >
      <span className="h-full w-px shrink-0" />
      <span className="shrink-0 whitespace-nowrap">{children}</span>
    </span>
  );
}

function DayLink({ day, className, children }: { day: Date; className?: string; children: React.ReactNode }) {
  return (
    <Link href={`/day/${localDateKey(day)}`} title={`Open ${format(day, "d MMMM yyyy")}`} className={className}>
      {children}
    </Link>
  );
}

/** A day's mood as a dot; a bare ring when the day is unrated. */
function MoodDot({ mood, onAccent }: { mood: Mood | null; onAccent?: boolean }) {
  return (
    <span
      className={cn(
        "size-3.5 shrink-0 rounded-full",
        mood && moodDotClass(mood),
        onAccent ? "border-2 border-on-app" : !mood && "border-2 border-muted-foreground/60",
      )}
    />
  );
}

function MoodSelect({
  day,
  mood,
  score,
  moods,
  onRate,
  onAccent,
  className,
}: {
  day: Date;
  mood: Mood | null;
  score: number | null;
  moods: Mood[];
  onRate?: (dateStr: string, score: number) => void;
  onAccent?: boolean;
  className?: string;
}) {
  return (
    <Select value={score} onValueChange={(value: number | null) => value != null && onRate?.(localDateKey(day), Number(value))}>
      <SelectTrigger
        aria-label={`Mood on ${format(day, "EEEE d MMMM")}: ${mood?.label ?? "not rated"}`}
        className={cn(
          "justify-center gap-0 rounded-xl border-none bg-transparent p-0 dark:bg-transparent dark:hover:bg-transparent [&>svg]:hidden",
          className,
        )}
      >
        <MoodDot mood={mood} onAccent={onAccent} />
      </SelectTrigger>
      <SelectContent>
        {moods.map((option) => (
          <SelectItem key={option.id} value={option.value}>
            <span className="flex items-center gap-2">
              <span className={cn("inline-block size-3 rounded-full", moodDotClass(option))} />
              {option.label}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
