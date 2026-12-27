import { cn } from "@/lib/shared/utils";

import { DashSection } from "./DashSection";

/**
 * Stand-ins for what Dash is still reading. The boot skeleton and the live page
 * draw the same ones, so the handoff between them moves nothing.
 *
 * They are lighter than the usual bone, which all but vanishes on Dash's near-black
 * ground and looks like a hole in a coloured panel. They pulse by opacity, which
 * keeps running while the database holds up the page.
 */
export function DashBone({ className }: { className: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-full bg-foreground/15", className)} />;
}

/** The day's mood, the size of `MoodPicker`. */
export function MoodBones({ className }: { className?: string }) {
  return (
    <div data-slot="mood-bones" className={cn("flex items-center gap-1", className)}>
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="grid h-[46px] w-11 place-items-center">
          <DashBone className="size-[38px]" />
        </div>
      ))}
      <DashBone className="ml-2 h-4 w-14" />
    </div>
  );
}

export function QuoteBones() {
  return (
    <DashSection app="quotes" id="quote-of-the-day" label="Quote of the day">
      <DashBone className="mt-5 h-6 w-11/12" />
      <DashBone className="mt-3 h-6 w-2/3" />
      <DashBone className="mt-4 h-4 w-32" />
      <div className="h-13" />
    </DashSection>
  );
}

export function RevisitBones() {
  return (
    <DashSection app="bookmarks" id="revisit-bookmark" label="Revisit">
      <div className="mt-4 flex items-center gap-3.5">
        <DashBone className="size-[52px] shrink-0 rounded-[15px]" />
        <DashBone className="h-5 w-1/2" />
      </div>
      <div className="h-13" />
    </DashSection>
  );
}

/** Rows the height of a due task's. */
export function TaskBones() {
  return ["w-3/5", "w-2/5", "w-1/2"].map((width) => (
    <div key={width} data-slot="task-bone" className="flex h-12 items-center gap-[15px] pl-2.5">
      <DashBone className="size-6 shrink-0" />
      <DashBone className={cn("h-4", width)} />
    </div>
  ));
}
