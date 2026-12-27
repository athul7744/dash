"use client";

import { DashFrame } from "@/components/dashboard/DashFrame";
import { DashSection } from "@/components/dashboard/DashSection";
import { DayRing } from "@/components/dashboard/DayRing";
import { Skeleton } from "@/components/ui/skeleton";

/** A bone on a coloured panel: the usual grey would look like a hole in it. */
function PanelBone({ className }: { className: string }) {
  return <div className={`rounded-full bg-foreground/10 ${className}`} />;
}

/**
 * Dash before its data: the same frame, the ring as a plain band, and the panels
 * in their colours. Shared by the route `loading.tsx` and the cold-start boot
 * skeleton.
 */
export function DashboardLoadingSkeleton() {
  return (
    <DashFrame
      hero={
        <div role="status" aria-label="Loading" className="mx-auto flex w-full max-w-[400px] flex-col gap-[18px]">
          <DayRing hours={[]} colorMap={{}} now={new Date()} isLoading>
            <Skeleton className="h-4 w-36" />
            <Skeleton className="my-3 h-9 w-44" />
            <Skeleton className="h-4 w-28" />
          </DayRing>
          <div className="h-[52px] rounded-full border border-input bg-field" />
          <div className="flex h-[100px] justify-center gap-2.5 pt-1">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="size-[38px] rounded-full" />
            ))}
          </div>
        </div>
      }
    >
      <DashSection app="quotes" label="Quote of the day">
        <PanelBone className="mt-5 h-6 w-11/12" />
        <PanelBone className="mt-3 h-6 w-2/3" />
        <PanelBone className="mt-4 h-4 w-32" />
        <div className="h-13" />
      </DashSection>
      <DashSection app="bookmarks" label="Revisit">
        <div className="mt-4 flex items-center gap-3.5">
          <div className="size-[52px] shrink-0 rounded-[15px] bg-foreground/10" />
          <PanelBone className="h-5 w-1/2" />
        </div>
        <div className="h-13" />
      </DashSection>
      <DashSection app="tasks" label="Today's tasks">
        <PanelBone className="mt-6 h-5 w-3/5" />
        <PanelBone className="mt-7 h-5 w-2/5" />
      </DashSection>
    </DashFrame>
  );
}
