"use client";

import { useMemo, useState } from "react";
import { format, isAfter, startOfDay } from "date-fns";
import { BarChart3, Zap } from "lucide-react";
import { hourCellKey } from "@/lib/tracker/day-keys";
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

  const toggleCategory = (id: Category) => setSelectedCategory(selectedCategory === id ? null : id);
  const isDimmed = (id: Category) => Boolean(stats && selectedCategory && stats[selectedCategory] > 0 && selectedCategory !== id);

  return (
    <div className="rounded-[18px] border border-border bg-card p-4">
      <WidgetHeader icon={Zap} title="Productivity" subtitle={stats ? `${stats.total}h` : ""}>
          {stats && (
            <ToggleButton active={showDaily} onClick={() => setShowDaily(!showDaily)} icon={BarChart3} label="By day" />
          )}
      </WidgetHeader>

      {!stats ? (
        <HatchedEmpty label="No hours tracked" className="h-16" />
      ) : (
        <div className="flex min-h-[6.5rem] flex-col justify-center">
          {dailyBreakdown ? (
            <div className="mb-2 grid h-24 grid-cols-7 items-end gap-[5px]">
              {dailyBreakdown.map((d, i) => (
                <div key={i} className="flex h-full flex-col items-center justify-end gap-1">
                  {d.isFuture ? (
                    <div className="hatch w-full flex-1 rounded-md" />
                  ) : d.total > 0 ? (
                    <div className="bar-rise flex min-h-1 w-full flex-col-reverse overflow-hidden rounded-md transition-[height] duration-300" style={{ animationDelay: `${i * 30}ms`, height: `${(d.total / 24) * 100}%` }}>
                      {CATEGORIES.filter(({ id }) => d[id] > 0).map(({ id, dot }) => (
                        <div key={id} className={cn("transition-[height,opacity] duration-300", dot, isDimmed(id) && "opacity-40")} style={{ height: `${(d[id] / d.total) * 100}%` }} />
                      ))}
                    </div>
                  ) : null}
                  <span className="text-xs leading-none text-muted-foreground">{d.letter}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="bar-grow mb-2 flex h-7 gap-0.5 overflow-hidden rounded-[9px]">
              {CATEGORIES.filter(({ id }) => stats[id] > 0).map(({ id, label, dot }) => (
                // The legend below is the labelled control; the bar is a second way to the same pick.
                <div
                  key={id}
                  aria-hidden
                  className={cn("cursor-pointer transition-[width,opacity] duration-300", dot, isDimmed(id) && "opacity-40")}
                  style={{ width: `${(stats[id] / stats.total) * 100}%` }}
                  onClick={() => toggleCategory(id)}
                  title={`${label}: ${stats[id]}h`}
                />
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-4 text-sm">
            {CATEGORIES.map(({ id, label, dot }) => (
              <button
                key={id}
                type="button"
                aria-pressed={selectedCategory === id}
                disabled={stats[id] === 0}
                onClick={() => toggleCategory(id)}
                className={cn("flex h-11 items-center gap-1.5 rounded-md outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring sm:h-9", isDimmed(id) && "opacity-40")}
              >
                <span className={cn("size-2.5 rounded-full", dot)} />
                <span className="text-muted-foreground">{label}</span>
                <span className="font-medium text-foreground tabular-nums">
                  {stats[id]}h{id === "productive" ? ` (${stats.ratio}%)` : ""}
                </span>
              </button>
            ))}
          </div>

          {categoryActivities && categoryActivities.length > 0 && (
            <div key={selectedCategory} className="mt-1 animate-in space-y-1.5 border-t border-border pt-3 duration-200 fade-in-0 slide-in-from-top-1">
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
