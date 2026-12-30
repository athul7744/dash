import type { DueStatus } from "@/lib/events/recall";
import { RECALL_MONTHS } from "@/lib/events/recall";
import { cn } from "@/lib/shared/utils";

const TONE: Record<DueStatus["tone"], string> = {
  late: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  soon: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300",
  later: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
};

/** When an event is next due, in the colour of how pressing that is. */
export function DuePill({ due, className }: { due: DueStatus; className?: string }) {
  return (
    <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs leading-tight font-semibold whitespace-nowrap", TONE[due.tone], className)}>
      {due.label}
    </span>
  );
}

/** A year in twelve bars, one a month, filled where it happened. */
export function YearBars({ months, className }: { months: readonly number[]; className?: string }) {
  const active = months.filter((n) => n > 0).length;
  return (
    <div role="img" aria-label={`Happened in ${active} of the last ${RECALL_MONTHS} months`} className={cn("flex gap-1", className)}>
      {months.map((n, i) => (
        <span key={i} className={cn("h-4 flex-1 rounded-[5px] transition-colors duration-500", n > 0 ? "bg-app" : "bg-accent")} />
      ))}
    </div>
  );
}
