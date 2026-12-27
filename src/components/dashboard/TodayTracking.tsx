"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import type { TodayHours } from "@/hooks/use-today-hours";
import { itemColor } from "@/lib/shared/item-colors";
import { cn } from "@/lib/shared/utils";

import { DASH_LINK, DashSection } from "./DashSection";

/** The ring's hours as a figure, with each activity's share beside it. */
export function TodayTracking({ today }: { today: TodayHours }) {
  const { summary, colorMap, isLoading } = today;
  const [whole, tenth] = summary.totalHours.toFixed(1).split(".");

  return (
    <DashSection app="tracker" label="Tracked today">
      {isLoading ? (
        <Skeleton className="mt-2.5 h-16 w-52 bg-foreground/10" />
      ) : (
        <p className="mt-2.5 flex items-baseline gap-2.5">
          <span className="font-heading text-[64px] leading-none font-bold tracking-[-0.04em] text-foreground tabular-nums">
            {whole}
            <span className="text-app">.</span>
            {tenth}
          </span>
          <span className="font-serif text-[17px] leading-none text-foreground/75">hours logged</span>
        </p>
      )}

      {summary.activities.length > 0 ? (
        <ul className="mt-4 flex flex-wrap gap-2">
          {summary.activities.map((activity) => (
            <li
              key={activity.name}
              className={cn("rounded-full px-[13px] py-[7px] text-sm font-semibold", itemColor(colorMap[activity.name]).cell)}
            >
              {activity.name} {activity.count}h
            </li>
          ))}
        </ul>
      ) : !isLoading ? (
        <p className="mt-3 font-serif text-base text-foreground/75">You haven&apos;t logged today.</p>
      ) : null}

      <Link href="/tracker/week" className={cn(DASH_LINK, "mt-2")}>
        Open tracker
        <ArrowRight aria-hidden />
      </Link>
    </DashSection>
  );
}
