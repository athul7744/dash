"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import Link from "next/link";
import { format } from "date-fns";

import { TagColorMark } from "@/components/tags/TagColorMark";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { useHighlightsForDays } from "@/hooks/use-highlights";
import { useHourPainting } from "@/hooks/use-hour-painting";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useAllTags } from "@/hooks/use-tags";
import { summarizeDayHighlights } from "@/lib/highlights/highlights";
import { felt, move } from "@/lib/shared/flourish";
import { cn } from "@/lib/shared/utils";
import { tagColors } from "@/lib/tasks/colors";
import { ACTIVITY_CELL_CLASSES } from "@/lib/tracker/activities";
import { hourCellKey, localDateKey } from "@/lib/tracker/day-keys";
import { joinHours, type HourSlot } from "@/lib/tracker/hour-runs";
import { moodByValue, moodDotClass, moodHex, type Mood } from "@/lib/tracker/moods";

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
  /** Before the first hour of each stroke. */
  onStroke?: () => void;
  /** Map from "YYYY-MM-DD" → mood value */
  ratings?: Map<string, number>;
  onRate?: (dateStr: string, score: number) => void;
  /** The user's configured mood scale (worst→best). */
  moods: Mood[];
}

/** Hatching for an hour with nothing in it, on a ground just off the page's. */
export const EMPTY_HOUR_CLASS = "hatch bg-muted/40 text-muted-foreground [--hatch:color-mix(in_oklab,var(--foreground)_18%,transparent)]";

/** A day's name on a phone, which stays in view while its hours scroll under it. */
const STICKY_DAY = "sticky top-[var(--week-sticky-top,0px)] z-[15] bg-background pb-1.5";

type Layout = "week-columns" | "day-halves" | "day-strips";

/** Where an arrow key goes from an hour, as [days, hours], in each layout. */
const ARROW_STEPS: Record<Layout, Record<string, [number, number]>> = {
  "week-columns": { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] },
  "day-halves": { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [0, -12], ArrowRight: [0, 12] },
  "day-strips": { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] },
};

/** Too narrow on a strip to be sure of holding its name. */
const isShort = (slot: HourSlot) => slot.activity !== null && slot.length <= 2;

const hourLabel = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

/**
 * The hours of any number of days, wherever the app shows them. How many days there
 * are and how wide the screen is decide the layout:
 *
 * - one day: morning beside afternoon, an hour to a row, so every block has room for
 *   its name.
 * - several days on a phone: days across, hours down. One day is wide, labelled and
 *   paintable; the rest are slim, and scrolling over them scrolls the page.
 * - several days from `sm`: days down, hours across.
 *
 * Neighbouring hours of one activity join into a single block, labelled once.
 */
export function TimeGrid({ days, data, colorMap, brush, onPaint, onStroke, ratings, onRate, moods }: TimeGridProps) {
  const isPhone = useMediaQuery("(max-width: 639px)");
  const layout: Layout = days.length === 1 ? "day-halves" : isPhone ? "week-columns" : "day-strips";

  const dayKeys = useMemo(() => days.map((day) => localDateKey(day)), [days]);

  // The next days come in from the right, earlier ones from the left.
  const [shown, setShown] = useState({ first: dayKeys[0], from: 0 });
  if (shown.first !== dayKeys[0]) setShown({ first: dayKeys[0], from: dayKeys[0] > shown.first ? 1 : -1 });
  const slide = shown.from ? "slide-in-side" : "animate-fade-slide-in";
  const slideStyle = { "--slide-from": shown.from } as CSSProperties;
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
    onStroke,
    activityAt: (day, hour) => data.get(hourCellKey(localDateKey(day), hour))?.activityName,
    onPaint: (day, hour, ink) => {
      const cell = rootRef.current?.querySelector(`[data-day="${localDateKey(day)}"] [data-hour="${hour}"]`);
      move(cell, ink === null ? "shrink" : "paint");
      onPaint(day, hour, data.get(hourCellKey(localDateKey(day), hour)), ink);
    },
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
      slots: joinHours((hour) => data.get(hourCellKey(dayKey, hour))?.activityName, layout === "day-halves" ? 12 : 24),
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
    // A short block on a strip has a tag of its own.
    title: layout === "day-strips" && isShort(slot) ? undefined : slot.activity
      ? `${slot.activity} – ${hourLabel(slot.hour)}`
      : `${format(day, "EEE")} ${hourLabel(slot.hour)} (empty)`,
  });

  const groupLabel = (day: Date) => format(day, "EEEE d MMMM");
  const focusRing = "outline-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-foreground";

  if (layout === "day-halves") {
    return (
      <div ref={rootRef} onKeyDown={handleKeyDown} className="space-y-3">
        {entries.map(({ day, dayKey, isToday, slots }) => (
          <div key={dayKey} data-day={dayKey} className="grid grid-cols-2 gap-x-2.5 sm:gap-x-4">
            {/* Each half paints on its own: a thumb that drifts over the middle on its
                way down would otherwise leap twelve hours. */}
            {[0, 12].map((from) => (
              <div
                key={from}
                role="group"
                aria-label={`Hours of ${groupLabel(day)}, ${from === 0 ? "before" : "after"} noon`}
                {...bindHours(day, { perRow: 1, from, count: 12 })}
                className={cn("min-w-0 select-none", brush && "cursor-crosshair touch-none")}
              >
                {slots.slice(from, from + 12).map((slot) => (
                  <button
                    key={slot.hour}
                    {...hourProps(dayKey, day, slot)}
                    className={cn(
                      "relative flex h-9 w-full cursor-[inherit] items-center gap-1.5 border-t pr-3 pl-1.5 text-left text-[15px] leading-none font-semibold sm:h-8",
                      slot.startsRun ? "rounded-t-[9px] border-transparent bg-clip-padding" : slot.activity ? "border-black/15" : "border-transparent",
                      slot.endsRun && "rounded-b-[9px]",
                      fillOf(slot.activity),
                      brush && "hover:brightness-110",
                      focusRing,
                    )}
                  >
                    <span
                      className={cn(
                        "w-6 shrink-0 rounded-md py-1 text-center text-xs font-medium tabular-nums",
                        isToday && slot.hour === now.getHours() && "bg-foreground text-background",
                      )}
                    >
                      {slot.hour}
                    </span>
                    {slot.activity && slot.startsRun ? (
                      <>
                        <span className="min-w-0 flex-1 truncate py-1">{slot.activity}</span>
                        <span className="text-[13px] font-medium tabular-nums">{slot.length}h</span>
                      </>
                    ) : null}
                  </button>
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  }

  if (layout === "week-columns") {
    return (
      <div key={dayKeys[0]} ref={rootRef} onKeyDown={handleKeyDown} style={slideStyle} className={cn("flex gap-[3px]", slide)}>
        <div aria-hidden className="w-[22px] shrink-0 text-center text-xs leading-[21px] text-muted-foreground tabular-nums">
          <div className={cn(STICKY_DAY, "h-[88px]")} />
          {Array.from({ length: 24 }, (_, hour) => (
            <div key={hour} className="h-[21px]">{hour}</div>
          ))}
        </div>
        {entries.map(({ day, dayKey, isActive, mood, score, markColors, slots }) => {
          const mark = <TagColorMark colors={markColors} size={8} />;
          if (!isActive) {
            const widen = () => setCursor((current) => ({ ...current, dayKey }));
            return (
              <div key={dayKey} data-day={dayKey} className="min-w-0 flex-1">
                <div className={STICKY_DAY}>
                  <button
                    type="button"
                    onClick={() => {
                      focusNextRef.current = "day";
                      widen();
                    }}
                    aria-label={`Show ${groupLabel(day)}${mood ? `, mood ${mood.label}` : ""}`}
                    className="relative flex h-[82px] w-full flex-col items-center justify-center gap-1.5 rounded-[14px] bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="text-xs font-bold">{format(day, "EEEEE")}</span>
                    <span className="font-serif text-[22px] leading-none font-medium">{format(day, "d")}</span>
                    {ratings ? <MoodDot mood={mood} /> : null}
                    {markColors.length > 0 ? <span className="absolute top-1.5 right-1.5 flex">{mark}</span> : null}
                  </button>
                </div>
                {/* The header above says and does the same, so this is for the thumb only. */}
                <div aria-hidden onClick={widen} className="cursor-pointer">
                  {slots.map((slot) => (
                    <div
                      key={slot.hour}
                      className={cn(
                        "h-[21px] border-t",
                        slot.startsRun ? "rounded-t-[7px] border-transparent bg-clip-padding" : slot.activity ? "border-black/15" : "border-transparent",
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
              <div className={STICKY_DAY}>
                <div className="flex h-[82px] flex-col rounded-[14px] bg-app text-on-app">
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
              </div>
              {/* With a brush in hand a drag here paints; without one it scrolls. */}
              <div
                role="group"
                aria-label={`Hours of ${groupLabel(day)}`}
                {...bindHours(day, { perRow: 1 })}
                data-no-swipe={brush ? "" : undefined}
                className={cn("select-none", brush && "touch-none")}
              >
                {slots.map((slot) => (
                  <button
                    key={slot.hour}
                    {...hourProps(dayKey, day, slot)}
                    className={cn(
                      "relative flex h-[21px] w-full scroll-mt-[calc(var(--week-sticky-top,0px)+88px)] items-center gap-1.5 border-t px-[9px] text-left text-[13px] leading-none font-semibold",
                      slot.startsRun ? "rounded-t-[7px] border-transparent bg-clip-padding" : slot.activity ? "border-black/15" : "border-transparent",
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
    <div key={dayKeys[0]} ref={rootRef} onKeyDown={handleKeyDown} style={slideStyle} className={slide}>
      <div aria-hidden className="mb-1.5 ml-[138px] flex text-xs text-muted-foreground tabular-nums">
        {Array.from({ length: 24 }, (_, hour) => (
          <span key={hour} className="min-w-0 flex-1 pl-[3px] max-lg:pl-px">{hour}</span>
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
              data-no-swipe={brush ? "" : undefined}
              className={cn("flex min-w-0 flex-1 select-none", brush && "cursor-crosshair [touch-action:pan-y]")}
            >
              {slots.map((slot) => (
                <button
                  key={slot.hour}
                  {...hourProps(dayKey, day, slot)}
                  className={cn(
                    "group/hour relative h-[42px] min-w-0 flex-1 cursor-[inherit] border-l text-[13px] leading-none font-semibold",
                    slot.startsRun ? "z-[1] rounded-l-[7px] border-transparent bg-clip-padding" : slot.activity ? "border-black/15" : "border-transparent",
                    slot.endsRun && "rounded-r-[7px]",
                    fillOf(slot.activity),
                    brush && "hover:brightness-110",
                    focusRing,
                    "hover:z-20 focus-visible:z-20 pointer-coarse:focus:z-20",
                  )}
                >
                  {slot.activity && slot.startsRun ? <BlockLabel hours={slot.length}>{slot.activity}</BlockLabel> : null}
                  {isShort(slot) ? <BlockTag hour={slot.hour}>{`${slot.activity}, ${hourLabel(slot.hour)}`}</BlockTag> : null}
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
 * A block's name on a strip. It breaks between words onto a second line, and a word
 * too long for the block fades out at its edge. An hour alone is narrow, so its name
 * is set smaller, and `BlockTag` has it in full.
 */
function BlockLabel({ hours, children }: { hours: number; children: string }) {
  const alone = hours === 1;
  return (
    <span
      className={cn(
        "pointer-events-none absolute inset-y-0 flex items-center overflow-hidden text-left [mask-image:linear-gradient(90deg,#000_calc(100%-3px),transparent)]",
        // Below `lg` an hour is too narrow for any of its name.
        alone ? "left-[2px] text-xs font-medium tracking-[-0.05em] max-lg:hidden" : "left-1.5",
      )}
      style={{ width: `calc(${hours * 100}% - ${alone ? 2 : 8}px)` }}
    >
      <span className="line-clamp-2 leading-[1.2]">{children}</span>
    </span>
  );
}

/** The whole name of a short block, over it while it is pointed at or reached by key, or after a tap. */
function BlockTag({ hour, children }: { hour: number; children: string }) {
  return (
    <span
      data-slot="block-tag"
      aria-hidden
      className={cn(
        "pointer-events-none absolute bottom-[calc(100%+4px)] hidden rounded-lg bg-foreground px-2.5 py-1.5 text-[13px] leading-tight whitespace-nowrap text-background shadow-lg group-hover/hour:block group-focus-visible/hour:block pointer-coarse:group-focus/hour:block",
        // Late blocks open leftwards, or theirs would run off the page.
        hour < 18 ? "left-0" : "right-0",
      )}
    >
      {children}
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
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <Select
      value={score}
      onValueChange={(value: number | null) => {
        if (value == null) return;
        felt(triggerRef.current?.firstElementChild, moodHex(moodByValue(moods, value)));
        onRate?.(localDateKey(day), Number(value));
      }}
    >
      <SelectTrigger
        ref={triggerRef}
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
