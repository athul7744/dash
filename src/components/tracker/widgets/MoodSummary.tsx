"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";
import { Lightbulb, Smile } from "lucide-react";
import { hourCellKey } from "@/lib/tracker/day-keys";
import { cn } from "@/lib/shared/utils";
import { WidgetProps, COLOR_HEX } from "./types";
import { moodByValue, moodHex, moodRange, moodTier } from "@/lib/tracker/moods";
import { WidgetHeader, WidgetFigure, ToggleButton, DismissButton, HatchedEmpty, ActivityItem } from "./shared";

export function MoodSummary({ days, data, colorMap, categoryMap, ratings, moods }: WidgetProps) {
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [showInsights, setShowInsights] = useState(false);
  const range = moodRange(moods);
  const insights = useMemo(() => {
    if (!ratings || ratings.size === 0) return null;
    const scores = Array.from(ratings.values());
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;

    // Best day: find highest-rated day and its top activity
    let bestDate: string | null = null;
    let bestScore = 0;
    for (const [dateStr, score] of ratings) {
      if (score > bestScore) { bestScore = score; bestDate = dateStr; }
    }

    let bestDayActivity: { name: string; hours: number; color: string } | null = null;
    if (bestDate) {
      const counts: Record<string, number> = {};
      for (let h = 0; h < 24; h++) {
        const key = hourCellKey(bestDate, h);
        const cell = data.get(key);
        if (cell?.activityName && categoryMap[cell.activityName] !== "sleep") {
          counts[cell.activityName] = (counts[cell.activityName] || 0) + 1;
        }
      }
      const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
      if (top) {
        bestDayActivity = { name: top[0], hours: top[1], color: COLOR_HEX[colorMap[top[0]]] || "#6b7280" };
      }
    }

    // Streak: consecutive good-or-better days (>= scale midpoint)
    let streak = 0, maxStreak = 0;
    for (const day of days) {
      const score = ratings.get(format(day, "yyyy-MM-dd"));
      if (score && score >= range.mid) { streak++; maxStreak = Math.max(maxStreak, streak); }
      else { streak = 0; }
    }

    // Sleep on good vs bad days (tier relative to the configured scale)
    let goodSleep = 0, goodCount = 0, badSleep = 0, badCount = 0;
    for (const [dateStr, score] of ratings) {
      let sleep = 0;
      for (let h = 0; h < 24; h++) {
        const key = hourCellKey(dateStr, h);
        const an = data.get(key)?.activityName;
        if (an && categoryMap[an] === "sleep") sleep++;
      }
      if (sleep > 0) {
        const tier = moodTier(score, range);
        if (tier === "good") { goodSleep += sleep; goodCount++; }
        else if (tier === "bad") { badSleep += sleep; badCount++; }
      }
    }

    return {
      avg: Math.round(avg * 10) / 10,
      count: scores.length,
      bestDayActivity,
      bestScore,
      streak: maxStreak,
      sleepGood: goodCount > 0 ? Math.round((goodSleep / goodCount) * 10) / 10 : null,
      sleepBad: badCount > 0 ? Math.round((badSleep / badCount) * 10) / 10 : null,
    };
  }, [ratings, data, days, colorMap, categoryMap, range]);

  // Per-day detail for selected dot
  const dayDetail = useMemo(() => {
    if (!selectedDay || !ratings) return null;
    const score = ratings.get(selectedDay);
    if (!score) return null;

    const counts: Record<string, number> = {};
    let sleepHours = 0;
    for (let h = 0; h < 24; h++) {
      const key = hourCellKey(selectedDay, h);
      const cell = data.get(key);
      if (cell?.activityName) {
        if (categoryMap[cell.activityName] === "sleep") {
          sleepHours++;
        } else {
          counts[cell.activityName] = (counts[cell.activityName] || 0) + 1;
        }
      }
    }
    const activities = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, hours]) => ({ name, hours, color: COLOR_HEX[colorMap[name]] || "#6b7280" }));

    const day = days.find((d) => format(d, "yyyy-MM-dd") === selectedDay);
    const dayName = day ? format(day, "EEEE") : selectedDay;

    return { score, label: moodByValue(moods, score)?.label ?? "—", dayName, activities, sleepHours };
  }, [selectedDay, ratings, data, days, colorMap, categoryMap, moods]);

  if (!insights || !ratings) {
    return (
      <div className="flex h-full flex-col rounded-[18px] border border-border bg-card p-4">
        <WidgetHeader icon={Smile} title="Mood" />
        <HatchedEmpty label="No days rated" className="min-h-28 flex-1" />
      </div>
    );
  }

  return (
    <div className="rounded-[18px] border border-border bg-card p-4 flex flex-col relative h-full">
      <WidgetHeader icon={Smile} title="Mood" className="relative z-20">
          {dayDetail && (
            <DismissButton onClick={() => setSelectedDay(null)} />
          )}
          <ToggleButton active={showInsights} onClick={() => { setShowInsights(!showInsights); setSelectedDay(null); }} icon={Lightbulb} label="Insights" />
      </WidgetHeader>

      {dayDetail ? (
        <WidgetFigure value={dayDetail.label} detail={dayDetail.dayName} />
      ) : (
        <WidgetFigure value={insights.avg} unit={`of ${range.max}`} detail={`${insights.count} of 7 days rated`} />
      )}

      <div className="mt-auto grid grid-cols-7 gap-[5px]">
        {days.map((day) => {
          const dateKey = format(day, "yyyy-MM-dd");
          const mood = moodByValue(moods, ratings.get(dateKey));
          const isSelected = selectedDay === dateKey;
          return (
            <button
              type="button"
              key={dateKey}
              disabled={!mood}
              aria-label={`${format(day, "EEEE")}: ${mood?.label ?? "not rated"}`}
              aria-pressed={isSelected}
              title={mood ? `${format(day, "EEE")}: ${mood.label}` : format(day, "EEE")}
              onClick={() => setSelectedDay(isSelected ? null : dateKey)}
              className={cn(
                "flex min-w-0 flex-col items-center gap-[7px] rounded-md pt-2 outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring",
                selectedDay !== null && !isSelected && "opacity-40",
              )}
            >
              <span
                className={cn("aspect-square w-full max-w-6 rounded-full", !mood && "bg-accent", isSelected && "ring-2 ring-foreground ring-offset-2 ring-offset-card")}
                style={mood ? { backgroundColor: moodHex(mood) } : undefined}
              />
              <span className={cn("text-xs leading-none", isSelected ? "font-semibold text-foreground" : "text-muted-foreground")}>{format(day, "EEEEE")}</span>
            </button>
          );
        })}
      </div>

      {/* Insights overlay — week insights + per-day detail */}
      {(showInsights || dayDetail) && (
        <div
          className="absolute inset-x-0 top-12 bottom-0 flex flex-col rounded-b-[18px] overflow-hidden z-10"
          onClick={() => { setShowInsights(false); setSelectedDay(null); }}
        >
          <div className="absolute inset-0 bg-card/95" />
          <div className="relative z-10 px-4 pt-1 pb-4 space-y-2 w-full overflow-y-auto flex-1" onClick={(e) => e.stopPropagation()}>
            {dayDetail ? (
              <>
                <div className="text-sm font-semibold text-foreground mb-1">{dayDetail.dayName} · {dayDetail.label}</div>
                {dayDetail.activities.map((a) => (
                  <ActivityItem key={a.name} name={a.name} color={a.color} value={`${a.hours}h`} />
                ))}
                {dayDetail.sleepHours > 0 && (
                  <div className="text-sm text-muted-foreground">{dayDetail.sleepHours}h of sleep</div>
                )}
                {dayDetail.activities.length === 0 && dayDetail.sleepHours === 0 && (
                  <div className="text-sm text-muted-foreground">No activities tracked</div>
                )}
              </>
            ) : (
              <>
                {insights.bestDayActivity && (
                  <ActivityItem name={insights.bestDayActivity.name} color={insights.bestDayActivity.color} value={`${insights.bestDayActivity.hours}h, best day`} />
                )}
                {insights.streak > 0 && (
                  <div className="text-sm text-muted-foreground">{insights.streak} good {insights.streak === 1 ? "day" : "days"} in a row</div>
                )}
                {insights.sleepGood !== null && insights.sleepBad !== null && (
                  <div className="text-sm text-muted-foreground">Slept {insights.sleepGood}h on good days, {insights.sleepBad}h on bad</div>
                )}
                {insights.sleepGood !== null && insights.sleepBad === null && (
                  <div className="text-sm text-muted-foreground">Slept {insights.sleepGood}h on good days</div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
