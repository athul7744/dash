"use client";

import { useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";

import { useCachedQuery } from "@/hooks/use-cached-query";
import { useMoods } from "@/hooks/use-moods";
import { useStarters } from "@/hooks/use-starters";
import { useOptimisticValue } from "@/hooks/use-optimistic-value";
import { burst, move } from "@/lib/shared/flourish";
import { haptic } from "@/lib/shared/haptics";
import { SPRING_SOFT } from "@/lib/shared/motion";
import { cn } from "@/lib/shared/utils";
import { localDateKey } from "@/lib/tracker/day-keys";
import { moodByValue, moodHex } from "@/lib/tracker/moods";
import { setDailyRating } from "@/lib/tracker/ratings";

import { MoodBones } from "./DashBones";
import { MoodFace } from "./MoodFace";

/**
 * A day's mood as a row of dots — one per configured mood (worst→best). Writes
 * to `daily_ratings` (local date key) via the shared upsert; optimistic until
 * the watched query catches up. Shared with the tracker, so setting it here
 * reflects there and vice-versa. Defaults to today; pass `dateKey`/`prompt` to
 * rate another day (e.g. late-night catch-up on yesterday).
 */
export function MoodPicker({
  className,
  dateKey,
  prompt = "How's today?",
}: {
  className?: string;
  dateKey?: string;
  prompt?: string;
}) {
  const localKey = dateKey ?? localDateKey(new Date());
  const moods = useMoods();
  const starters = useStarters();

  const { data: ratingRows, isLoading } = useCachedQuery<{ score: number }>(
    `SELECT score FROM daily_ratings WHERE rating_date = ? LIMIT 1`,
    [localKey],
  );
  const [score, setScore] = useOptimisticValue<number | null>(ratingRows[0]?.score ?? null);
  const reduce = useReducedMotion();
  const activeMood = moodByValue(moods, score);

  // The mood picked here just now, whose face draws itself.
  const [picked, setPicked] = useState<number | null>(null);

  const pick = (value: number, good: number, button: Element, hex: string) => {
    // Picking the mood already set clears it.
    const next = score === value ? null : value;
    setScore(next);
    setPicked(next);
    haptic();
    const dot = button.firstElementChild;
    if (next === null) move(dot, "shrink");
    else {
      move(dot, good < 0.34 ? "droop" : good < 0.67 ? "sway" : "hop");
      if (good >= 0.67) burst(button, { color: hex });
    }
    void setDailyRating(localKey, next);
  };

  if (starters.ready && !starters.hasMoods) {
    return (
      <Link href="/tracker/week" className={cn("inline-flex min-h-11 items-center font-serif text-base text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring", className)}>
        Set up moods to rate your days
      </Link>
    );
  }
  if (isLoading) return <MoodBones className={className} />;

  return (
    <div role="group" aria-label={prompt} className={cn("flex flex-wrap items-center gap-1", className)}>
      {moods.map((mood, index) => {
        const good = moods.length > 1 ? index / (moods.length - 1) : 1;
        const active = score === mood.value;
        const hex = moodHex(mood);
        return (
          <motion.button
            key={mood.id}
            type="button"
            onClick={(event) => pick(mood.value, good, event.currentTarget, hex)}
            title={mood.label}
            aria-label={mood.label}
            aria-pressed={active}
            animate={{ scale: reduce ? 1 : active ? 1.1 : 1 }}
            whileHover={reduce ? undefined : { scale: active ? 1.1 : 1.05 }}
            whileTap={reduce ? undefined : { scale: 0.9 }}
            transition={reduce ? { duration: 0 } : SPRING_SOFT}
            className="grid h-[46px] w-11 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span
              className={cn(
                "grid size-[38px] place-items-center rounded-full border-[1.5px] transition-colors",
                active ? "border-transparent" : "border-input",
              )}
              style={active ? { backgroundColor: hex } : undefined}
            >
              {active ? <MoodFace good={good} draw={picked === mood.value} /> : <span className="size-[15px] rounded-full" style={{ backgroundColor: hex }} />}
            </span>
          </motion.button>
        );
      })}
      <span className="ml-2 min-w-14 font-serif text-base leading-none text-muted-foreground">
        {activeMood ? activeMood.label : prompt}
      </span>
    </div>
  );
}
