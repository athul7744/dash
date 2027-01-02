"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";

import { useFirstRunStage } from "@/hooks/use-first-run";
import { useGreeting } from "@/hooks/use-greeting";
import { useHeroAction } from "@/hooks/use-hero-action";
import type { TodayHours } from "@/hooks/use-today-hours";

import { MoodBones } from "./DashBones";
import { DashboardGreeting } from "./DashboardGreeting";
import { DayRing } from "./DayRing";
import { HeroAction } from "./HeroAction";
import { HeroSearch } from "./HeroSearch";
import { MoodPicker } from "./MoodPicker";

/**
 * The still centre: the day's ring around the greeting, the search field (which
 * opens the shared popup), the day's mood, and the one nudge worth making now.
 *
 * Late at night the mood asked about is yesterday's, if it was never set. The
 * mood and nudge share a space tall enough for both from the start, so neither
 * arriving moves the sections below. Only the greeting fades in: the skeleton has
 * already drawn the ring and the field, and fading those would blink.
 */
export function DashboardHero({ today, onOpenSearch }: { today: TodayHours; onOpenSearch: () => void }) {
  const { greeting, subline, date } = useGreeting();
  const { kind, topTask, yesterdayKey, ready } = useHeroAction();
  const [stage] = useFirstRunStage();
  // Someone new has one thing to do first: see the list.
  const nudge = stage === "starting" ? "start" : kind === "none" || kind === "mood" || kind === "moodYesterday" ? null : kind;
  const reduce = useReducedMotion();
  const fade = {
    initial: reduce ? (false as const) : { opacity: 0, y: 4 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: reduce ? 0 : 0.4, ease: "easeOut" as const },
  };

  return (
    <div className="mx-auto flex w-full max-w-[400px] flex-col gap-[18px]">
      <DayRing hours={today.hours} colorMap={today.colorMap} now={today.now} isLoading={today.isLoading}>
        <div className="skeleton-settle-in flex flex-col items-center">
          <DashboardGreeting greeting={greeting} subline={subline} date={date} />
        </div>
      </DayRing>

      <HeroSearch onOpen={onOpenSearch} />

      <div className="flex min-h-[100px] flex-col items-center gap-2">
        {/* What is known on arrival comes in with the screen; what comes later fades in. */}
        <AnimatePresence initial={false}>
        {ready ? (
          <motion.div key={kind === "moodYesterday" ? yesterdayKey : "today"} {...fade}>
            {kind === "moodYesterday" ? (
              <MoodPicker className="justify-center" dateKey={yesterdayKey} prompt="How was yesterday?" />
            ) : (
              <MoodPicker className="justify-center" />
            )}
          </motion.div>
        ) : (
          <MoodBones key="bones" />
        )}
        {ready && nudge ? (
          <motion.div key={nudge} {...fade}>
            <HeroAction kind={nudge} topTask={topTask} />
          </motion.div>
        ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}
