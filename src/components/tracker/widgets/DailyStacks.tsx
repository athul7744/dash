"use client";

import { useMemo, useState } from "react";
import { format, isAfter, startOfDay } from "date-fns";
import { Moon, BarChart3 } from "lucide-react";
import { hourCellKey } from "@/lib/tracker/day-keys";
import { cn } from "@/lib/shared/utils";
import { WidgetProps, COLOR_HEX } from "./types";
import { WidgetHeader, ToggleButton, DismissButton, WheelOverlay } from "./shared";

export function DailyStacks({ days, data, colorMap, categoryMap }: WidgetProps) {
  const [excludeSleep, setExcludeSleep] = useState(false);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const today = startOfDay(new Date());

  const dailyData = useMemo(() => {
    return days.map((day) => {
      const dateKey = format(day, "yyyy-MM-dd");
      const isFuture = isAfter(startOfDay(day), today);
      const activities: Record<string, number> = {};
      let total = 0;

      for (let h = 0; h < 24; h++) {
        const key = hourCellKey(dateKey, h);
        const cell = data.get(key);
        if (cell?.activityName) {
          if (excludeSleep && categoryMap[cell.activityName] === "sleep") continue;
          activities[cell.activityName] = (activities[cell.activityName] || 0) + 1;
          total++;
        }
      }

      // Sort by hours descending for consistent stacking
      const segments = Object.entries(activities)
        .sort((a, b) => b[1] - a[1])
        .map(([name, hours]) => ({
          name,
          hours,
          color: COLOR_HEX[colorMap[name]] || "#6b7280",
          percentage: total > 0 ? (hours / 24) * 100 : 0,
        }));

      return { day: format(day, "EEE"), letter: format(day, "EEEEE"), segments, total, isFuture };
    });
  }, [days, data, colorMap, categoryMap, excludeSleep, today]);

  // A day with nothing to list, as when sleep was all it had, counts as not picked.
  const picked = selectedDay !== null && dailyData[selectedDay].segments.length > 0 ? dailyData[selectedDay] : null;

  const totalHours = dailyData.filter((d) => !d.isFuture).reduce((s, d) => s + d.total, 0);

  return (
    <div className="rounded-[18px] border border-border bg-card p-3 flex flex-col relative h-full min-h-[258px]">
      <WidgetHeader icon={BarChart3} title={picked?.day ?? "Daily"} subtitle={totalHours > 0 ? `${picked?.total ?? totalHours}h` : undefined} className="relative z-20">
          {picked && (
            <DismissButton onClick={() => setSelectedDay(null)} />
          )}
          {totalHours > 0 && (
            <ToggleButton active={excludeSleep} onClick={() => setExcludeSleep(!excludeSleep)} icon={Moon} label="Hide sleep" />
          )}
      </WidgetHeader>

      <div className="flex-1">
        <div className={cn("grid grid-cols-7 gap-[5px] items-end h-full min-h-[80px] transition-all duration-300 ease-in-out", picked && "opacity-15")}>
          {dailyData.map((d, i) => (
            <button
              type="button"
              key={d.day}
              className="flex h-full min-w-0 flex-col items-center justify-end gap-1 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
              disabled={d.isFuture || d.total === 0}
              aria-label={`${d.day}: ${d.total}h tracked`}
              onClick={() => setSelectedDay(selectedDay === i ? null : i)}
            >
              {/* Stacked bar or future placeholder */}
              {d.isFuture ? (
                <span className="hatch w-full flex-1 rounded-md" />
              ) : d.total > 0 ? (
                <div className="bar-rise w-full flex flex-col-reverse rounded-md overflow-hidden" style={{ animationDelay: `${i * 30}ms`, height: `${(d.total / 24) * 100}%`, minHeight: "6px", transition: "height 0.3s ease-in-out" }}>
                  {d.segments.map((seg) => (
                    <div
                      key={seg.name}
                      style={{ backgroundColor: seg.color, height: `${(seg.hours / d.total) * 100}%`, transition: "height 0.3s ease-in-out" }}
                      title={`${seg.name}: ${seg.hours}h`}
                    />
                  ))}
                </div>
              ) : null}
              {/* Hours label */}
              {d.total > 0 && <span className="text-xs leading-none font-medium text-foreground tabular-nums">{d.total}</span>}
              {/* Day label */}
              <span className="text-xs leading-none text-muted-foreground">{d.letter}</span>
            </button>
          ))}
        </div>

        {/* Overlay list for selected day */}
        {picked && (
          <WheelOverlay items={picked.segments} onClose={() => setSelectedDay(null)} />
        )}
      </div>
    </div>
  );
}
