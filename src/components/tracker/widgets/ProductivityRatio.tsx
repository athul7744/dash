"use client";

import { useMemo, useState, useEffect } from "react";
import { format, isAfter, startOfDay } from "date-fns";
import { BarChart3, Zap } from "lucide-react";
import { hourCellKey } from "@/lib/tracker/day-keys";
import { useDerivedState } from "@/hooks/use-derived-state";
import { cn } from "@/lib/shared/utils";
import { WidgetProps, COLOR_HEX } from "./types";
import { categoryToProductivityBucket } from "@/lib/tracker/activities";
import { WidgetHeader, ToggleButton, HatchedEmpty, ActivityItem } from "./shared";

type Category = "productive" | "passive" | "other";

/** In the order the bars stack. */
const CATEGORIES: { id: Category; label: string; dot: string }[] = [
  { id: "productive", label: "Productive", dot: "bg-emerald-500" },
  { id: "other", label: "Other", dot: "bg-slate-500" },
  { id: "passive", label: "Passive", dot: "bg-orange-400" },
];

export function ProductivityRatio({ days, data, colorMap, categoryMap }: WidgetProps) {
  const today = startOfDay(new Date());
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);
  const [showDaily, setShowDaily] = useState(false);
  // Switching between the weekly and daily shape restarts the bars from zero.
  // Derived from `showDaily` so the reset happens during the render that
  // changes it, before paint — a ref read during render is neither guaranteed
  // to be up to date nor allowed to schedule this.
  const [animated, setAnimated] = useDerivedState(showDaily, () => false);

  // After rendering with animated=false, schedule animated=true for next frame
  useEffect(() => {
    if (!animated) {
      const id = requestAnimationFrame(() => {
        requestAnimationFrame(() => setAnimated(true));
      });
      return () => cancelAnimationFrame(id);
    }
  }, [animated, setAnimated]);

  const stats = useMemo(() => {
    const validDates = new Set(days.filter((d) => !isAfter(startOfDay(d), today)).map((d) => format(d, "yyyy-MM-dd")));
    const counts = { productive: 0, passive: 0, other: 0 };
    const activities: Record<Category, Record<string, number>> = { productive: {}, passive: {}, other: {} };

    for (const [key, cell] of data) {
      const dateStr = key.split("|")[0];
      if (!validDates.has(dateStr)) continue;
      if (!cell.activityName) continue;
      const displayName = cell.activityName;

      const cat: Category = categoryToProductivityBucket(categoryMap[displayName]);

      counts[cat]++;
      activities[cat][displayName] = (activities[cat][displayName] || 0) + 1;
    }

    const total = counts.productive + counts.passive + counts.other;
    if (total === 0) return null;

    return {
      productive: counts.productive,
      passive: counts.passive,
      other: counts.other,
      total,
      ratio: Math.round((counts.productive / total) * 100),
      activities,
    };
  }, [data, days, today, categoryMap]);

  // Daily breakdown for the mini chart
  const dailyBreakdown = useMemo(() => {
    if (!showDaily) return null;
    return days.map((day) => {
      const dateKey = format(day, "yyyy-MM-dd");
      const isFuture = isAfter(startOfDay(day), today);
      const counts = { productive: 0, passive: 0, other: 0 };

      if (!isFuture) {
        for (let h = 0; h < 24; h++) {
          const key = hourCellKey(dateKey, h);
          const cell = data.get(key);
          if (!cell?.activityName) continue;
          counts[categoryToProductivityBucket(categoryMap[cell.activityName])]++;
        }
      }

      const total = counts.productive + counts.passive + counts.other;
      return { letter: format(day, "EEEEE"), isFuture, ...counts, total };
    });
  }, [showDaily, days, data, today, categoryMap]);

  // Activities for selected category
  const categoryActivities = useMemo(() => {
    if (!selectedCategory || !stats) return null;
    return Object.entries(stats.activities[selectedCategory])
      .sort((a, b) => b[1] - a[1])
      .map(([name, hours]) => ({ name, hours, color: COLOR_HEX[colorMap[name]] || "#6b7280" }));
  }, [selectedCategory, stats, colorMap]);

  /** A category's hours for the week, with the productive share beside its own. */
  const amount = (id: Category) => (stats ? `${stats[id]}h${id === "productive" ? ` (${stats.ratio}%)` : ""}` : "");

  const toggleCategory = (id: Category) => setSelectedCategory(selectedCategory === id ? null : id);

  return (
    <div className="rounded-[18px] border border-border bg-card p-4">
      <WidgetHeader icon={Zap} title="Productivity" subtitle={stats ? `${stats.total}h` : ""}>
          {stats && (
            <ToggleButton active={showDaily} onClick={() => { setShowDaily(!showDaily); setSelectedCategory(null); }} icon={BarChart3} label="By day" />
          )}
      </WidgetHeader>

      {!stats ? (
        <HatchedEmpty label="No hours tracked" className="h-16" />
      ) : showDaily && dailyBreakdown ? (
        <div className="min-h-[6.5rem]">
          {/* Daily mini stacked bars */}
          <div className="grid grid-cols-7 gap-[5px] items-end h-24 mb-3">
            {dailyBreakdown.map((d, i) => {
              const maxH = 24;
              return (
                <div key={i} className="flex flex-col items-center gap-1 h-full justify-end">
                  {d.isFuture ? (
                    <div className="hatch w-full flex-1 rounded-md" />
                  ) : d.total > 0 ? (
                    <div className="w-full flex flex-col-reverse rounded-md overflow-hidden" style={{ height: animated ? `${(d.total / maxH) * 100}%` : "0%", minHeight: animated && d.total > 0 ? "4px" : "0", transition: "height 0.4s ease-out" }}>
                      {d.productive > 0 && <div className="bg-emerald-500" style={{ height: `${(d.productive / d.total) * 100}%`, transition: "height 0.3s ease-in-out" }} />}
                      {d.other > 0 && <div className="bg-slate-500" style={{ height: `${(d.other / d.total) * 100}%`, transition: "height 0.3s ease-in-out" }} />}
                      {d.passive > 0 && <div className="bg-orange-400" style={{ height: `${(d.passive / d.total) * 100}%`, transition: "height 0.3s ease-in-out" }} />}
                    </div>
                  ) : null}
                  <span className="text-xs leading-none text-muted-foreground">{d.letter}</span>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-muted-foreground">
            {CATEGORIES.map(({ id, label, dot }) => (
              <span key={id} className="flex items-center gap-1.5">
                <span className={cn("size-2.5 rounded-full", dot)} />
                {label}
                <span className="font-medium text-foreground tabular-nums">{amount(id)}</span>
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="min-h-[6.5rem] flex flex-col justify-center">
          <div className="mb-2 flex h-7 gap-0.5 overflow-hidden rounded-[9px]">
            {CATEGORIES.filter(({ id }) => stats[id] > 0).map(({ id, label, dot }) => (
              // The legend below is the labelled control; the bar is a second way to the same pick.
              <div
                key={id}
                aria-hidden
                className={cn("cursor-pointer", dot, selectedCategory !== null && selectedCategory !== id && "opacity-40")}
                style={{ width: animated ? `${(stats[id] / stats.total) * 100}%` : "0%", transition: "width 0.4s ease-out, opacity 0.3s ease-in-out" }}
                onClick={() => toggleCategory(id)}
                title={`${label}: ${stats[id]}h`}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 text-sm">
            {CATEGORIES.map(({ id, label, dot }) => (
              <button
                key={id}
                type="button"
                aria-pressed={selectedCategory === id}
                onClick={() => toggleCategory(id)}
                className={cn(
                  "flex h-11 items-center gap-1.5 rounded-md outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring sm:h-9",
                  selectedCategory !== null && selectedCategory !== id && "opacity-40",
                )}
              >
                <span className={cn("size-2.5 rounded-full", dot)} />
                <span className="text-muted-foreground">{label}</span>
                <span className="font-medium text-foreground tabular-nums">
                  {amount(id)}
                </span>
              </button>
            ))}
          </div>

          {/* Expanded category activities */}
          {categoryActivities && categoryActivities.length > 0 && (
            <div className="mt-1 pt-3 border-t border-border space-y-1.5">
              {categoryActivities.map((a) => (
                <ActivityItem key={a.name} name={a.name} color={a.color} value={`${a.hours}h`} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
