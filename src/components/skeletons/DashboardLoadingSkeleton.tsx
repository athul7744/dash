"use client";

import { DashBone, MoodBones, QuoteBones, RevisitBones, TaskBones } from "@/components/dashboard/DashBones";
import { DashFrame } from "@/components/dashboard/DashFrame";
import { DashSection } from "@/components/dashboard/DashSection";
import { DayRing } from "@/components/dashboard/DayRing";
import { HeroSearch } from "@/components/dashboard/HeroSearch";

/**
 * Dash before its data: the same frame and search field, a light going round the
 * ring, and stand-ins for the rest. Shared by the route `loading.tsx` and the
 * cold-start boot skeleton.
 */
export function DashboardLoadingSkeleton() {
  return (
    <DashFrame
      hero={
        <div role="status" aria-label="Loading" className="mx-auto flex w-full max-w-[400px] flex-col gap-[18px]">
          <DayRing hours={[]} colorMap={{}} now={new Date()} isLoading>
            <DashBone className="h-4 w-36" />
            <DashBone className="my-3.5 h-9 w-44" />
            <DashBone className="h-4 w-28" />
          </DayRing>
          <HeroSearch />
          <div className="flex min-h-[100px] flex-col items-center gap-2">
            <MoodBones />
          </div>
        </div>
      }
    >
      <QuoteBones />
      <RevisitBones />
      <DashSection app="tasks" id="today-tasks" label="Today's tasks">
        <div className="mt-2.5 -ml-2.5">
          <TaskBones />
        </div>
      </DashSection>
    </DashFrame>
  );
}
