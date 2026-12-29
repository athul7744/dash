"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  addWeeks,
  endOfISOWeek,
  format,
  getISODay,
  getISOWeek,
  getISOWeeksInYear,
  getISOWeekYear,
  getYear,
  isSameMonth,
  isSameYear,
  setISODay,
  setISOWeek,
  startOfISOWeek,
  subWeeks,
} from "date-fns";

import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { cn } from "@/lib/shared/utils";

interface WeekNavigatorProps {
  /** The reference date representing the current week */
  currentDate: Date;
  onDateChange: (date: Date) => void;
  pill?: boolean;
}

const STEP =
  "grid size-[46px] shrink-0 place-items-center rounded-full outline-none transition-[background-color,scale] hover:bg-accent active:scale-85 focus-visible:ring-2 focus-visible:ring-ring sm:size-10";
/** A select that reads as the words it sits among. */
const PLAIN_SELECT =
  "gap-0 rounded-md border-none bg-transparent px-1 py-0 dark:bg-transparent dark:hover:bg-transparent hover:underline hover:underline-offset-4 data-[size=default]:h-11 data-[size=default]:sm:h-9 [&>svg]:hidden";

/**
 * Which week is showing, with a step either side. The week number and the year are
 * themselves pickers, so a week far away is two taps and not a dozen.
 *
 * Weeks are ISO weeks: Monday first, and a week that crosses New Year belongs to the
 * year holding its Thursday, so the number and the year always go together.
 *
 * `pill` is the phone's: it floats above the app bar and leaves the dates out.
 */
export function WeekNavigator({ currentDate, onDateChange, pill }: WeekNavigatorProps) {
  const weekStart = startOfISOWeek(currentDate);
  const weekEnd = endOfISOWeek(currentDate);
  const weekNum = getISOWeek(currentDate);
  const year = getISOWeekYear(currentDate);

  const currentYear = getISOWeekYear(new Date());
  const years = Array.from({ length: 11 }, (_, i) => currentYear - 5 + i);
  const weeks = Array.from({ length: getISOWeeksInYear(currentDate) }, (_, i) => i + 1);

  return (
    <div
      className={cn(
        "flex items-center font-heading text-[17px] leading-none font-bold whitespace-nowrap",
        pill && "h-12 rounded-full border border-border bg-popover shadow-lg",
      )}
    >
      <button type="button" aria-label="Previous week" title="Previous week" onClick={() => onDateChange(subWeeks(currentDate, 1))} className={STEP}>
        <ChevronLeft className="size-5" aria-hidden />
      </button>

      {/* Items carry numbers, so the Select hands one back; null is the cleared state,
          which these two never offer. */}
      <Select
        value={weekNum}
        onValueChange={(value: number | null) => value !== null && onDateChange(setISOWeek(currentDate, value))}
      >
        <SelectTrigger aria-label={`Week ${weekNum}, choose a week`} className={cn(PLAIN_SELECT, "text-[17px] font-bold max-sm:text-[17px]")}>
          Week {weekNum}
        </SelectTrigger>
        <SelectContent>
          {weeks.map((week) => (
            <SelectItem key={week} value={week}>{week}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      <span className="flex items-center font-serif text-[15px] font-normal text-muted-foreground">
        {!pill ? (
          <span className="pl-1.5 max-lg:hidden">
            {format(weekStart, isSameMonth(weekStart, weekEnd) ? "d" : "d MMMM")} to {format(weekEnd, "d MMMM")}
          </span>
        ) : null}
        <Select
          value={year}
          onValueChange={(value: number | null) => {
            if (value === null) return;
            // The same weekday and week there; 53 becomes 52 where that year has no 53.
            // 4 January is always in week 1.
            const target = new Date(value, 0, 4);
            onDateChange(setISODay(setISOWeek(target, Math.min(weekNum, getISOWeeksInYear(target))), getISODay(currentDate)));
          }}
        >
          <SelectTrigger aria-label={`${year}, choose a year`} className={cn(PLAIN_SELECT, "text-[15px]")}>
            {pill || isSameYear(weekStart, weekEnd) ? year : `${getYear(weekStart)}/${format(weekEnd, "yy")}`}
          </SelectTrigger>
          <SelectContent>
            {years.map((itemYear) => (
              <SelectItem key={itemYear} value={itemYear}>{itemYear}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </span>

      <button type="button" aria-label="Next week" title="Next week" onClick={() => onDateChange(addWeeks(currentDate, 1))} className={STEP}>
        <ChevronRight className="size-5" aria-hidden />
      </button>
    </div>
  );
}
