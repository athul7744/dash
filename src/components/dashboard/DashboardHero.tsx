"use client";

import { Search } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

import { SearchHint } from "@/components/AppHeader";
import { useGreeting } from "@/hooks/use-greeting";
import { useHeroAction } from "@/hooks/use-hero-action";
import type { TodayHours } from "@/hooks/use-today-hours";
import { DURATION, EASE } from "@/lib/shared/motion";

import { DashboardGreeting } from "./DashboardGreeting";
import { DayRing } from "./DayRing";
import { HeroAction } from "./HeroAction";
import { MoodPicker } from "./MoodPicker";

/**
 * The still centre: the day's ring around the greeting, the search field (which
 * opens the shared popup), the day's mood, and the one nudge worth making now.
 *
 * Late at night the mood asked about is yesterday's, if it was never set. The
 * mood and nudge share a space tall enough for both from the start, so neither
 * arriving moves the sections below.
 */
export function DashboardHero({ today, onOpenSearch }: { today: TodayHours; onOpenSearch: () => void }) {
  const { greeting, subline, date } = useGreeting();
  const { kind, topTask, yesterdayKey, ready } = useHeroAction();
  const reduce = useReducedMotion();
  const fade = {
    initial: reduce ? (false as const) : { opacity: 0, y: 4 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: reduce ? 0 : 0.4, ease: "easeOut" as const },
  };

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DURATION.slow, ease: EASE.standard }}
      className="mx-auto flex w-full max-w-[400px] flex-col gap-[18px]"
    >
      <DayRing hours={today.hours} colorMap={today.colorMap} now={today.now} isLoading={today.isLoading}>
        <DashboardGreeting greeting={greeting} subline={subline} date={date} />
      </DayRing>

      <button
        type="button"
        onClick={onOpenSearch}
        aria-label="Search everything"
        className="flex h-[52px] w-full items-center gap-3 rounded-full border border-input bg-field px-5 text-left text-base text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:pr-3"
      >
        <Search className="size-[19px] shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate">Search everything</span>
        <span className="hidden sm:inline-flex">
          <SearchHint />
        </span>
      </button>

      <div className="flex min-h-[100px] flex-col items-center gap-2">
        {ready ? (
          <motion.div key={kind === "moodYesterday" ? yesterdayKey : "today"} {...fade}>
            {kind === "moodYesterday" ? (
              <MoodPicker className="justify-center" dateKey={yesterdayKey} prompt="How was yesterday?" />
            ) : (
              <MoodPicker className="justify-center" />
            )}
          </motion.div>
        ) : null}
        {ready && kind !== "none" && kind !== "mood" && kind !== "moodYesterday" ? (
          <motion.div key={kind} {...fade}>
            <HeroAction kind={kind} topTask={topTask} />
          </motion.div>
        ) : null}
      </div>
    </motion.div>
  );
}
