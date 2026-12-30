"use client";

import { useMemo, useState } from "react";
import { format, isAfter, startOfDay } from "date-fns";
import { Moon } from "lucide-react";
import { hourCellKey } from "@/lib/tracker/day-keys";
import { cn } from "@/lib/shared/utils";
import { WidgetProps } from "./types";
import { WidgetHeader, WidgetFigure, HatchedEmpty } from "./shared";

export function SleepStats({ days, data, categoryMap }: WidgetProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const stats = useMemo(() => {
    const today = startOfDay(new Date());
    const dailySleep: { day: string; letter: string; hours: number }[] = [];

    for (const day of days) {
      const dateKey = format(day, "yyyy-MM-dd");
      if (isAfter(startOfDay(day), today)) continue;
      let sleepHours = 0;
      for (let h = 0; h < 24; h++) {
        const key = hourCellKey(dateKey, h);
        const cell = data.get(key);
        if (cell?.activityName && categoryMap[cell.activityName] === "sleep") sleepHours++;
      }
      dailySleep.push({ day: format(day, "EEE"), letter: format(day, "EEEEE"), hours: sleepHours });
    }

    const withSleep = dailySleep.filter((d) => d.hours > 0);
    if (withSleep.length === 0) return null;

    const totalHours = withSleep.reduce((s, d) => s + d.hours, 0);
    const avg = Math.round((totalHours / withSleep.length) * 10) / 10;
    const min = Math.min(...withSleep.map((d) => d.hours));
    const max = Math.max(...withSleep.map((d) => d.hours));

    return { dailySleep, totalHours, avg, min, max, daysTracked: withSleep.length };
  }, [days, data, categoryMap]);

  // A day whose sleep was taken off can't be pressed again, so it lets go by itself.
  const picked = selectedIdx !== null && stats?.dailySleep[selectedIdx]?.hours ? stats.dailySleep[selectedIdx] : null;

  if (!stats) {
    return (
      <div className="flex h-full flex-col rounded-[18px] border border-border bg-card p-4">
        <WidgetHeader icon={Moon} title="Sleep" />
        <HatchedEmpty label="No sleep tracked" className="min-h-28 flex-1" />
      </div>
    );
  }

  return (
    <div className="rounded-[18px] border border-border bg-card p-4 h-full">
      <WidgetHeader icon={Moon} title="Sleep" />

      {picked ? (
        <WidgetFigure value={picked.hours} unit={picked.hours === 1 ? "hour" : "hours"} detail={picked.day} />
      ) : (
        <WidgetFigure value={stats.avg} unit="h average" detail={stats.min === stats.max ? `${stats.min}h every night` : `${stats.min} to ${stats.max}h a night`} />
      )}

      {/* Mini bar chart for daily sleep */}
      <div className="grid h-[76px] grid-cols-7 gap-[5px]">
        {stats.dailySleep.map((d, i) => {
          const isSelected = picked === d;
          return (
            <button
              type="button"
              key={d.day}
              disabled={d.hours === 0}
              aria-label={`${d.day}: ${d.hours}h of sleep`}
              aria-pressed={isSelected}
              title={`${d.day}: ${d.hours}h`}
              onClick={() => setSelectedIdx(isSelected ? null : i)}
              className="flex h-full min-w-0 flex-col items-center justify-end gap-[5px] rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex w-full flex-1 items-end">
                <span
                  className={cn("bar-rise w-full rounded-md bg-slate-500 transition-[opacity,height] duration-300", picked && !isSelected && "opacity-40")}
                  style={{ animationDelay: `${i * 30}ms`, height: d.hours > 0 ? `${Math.min(100, Math.max((d.hours / 12) * 100, 8))}%` : 0 }}
                />
              </span>
              <span className={cn("text-xs leading-none", isSelected ? "font-semibold text-foreground" : "text-muted-foreground")}>{d.letter}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
