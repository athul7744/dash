import type { ReactNode } from "react";

import { cn } from "@/lib/shared/utils";

/**
 * Names a list of items (all bookmarks, tasks due today) and counts them.
 * `className` carries each page's own top/bottom margin.
 */
export function CollectionHeading({
  label,
  count,
  late = false,
  action,
  className,
}: {
  label: ReactNode;
  count: number;
  /** Red, for a list of things past their date. */
  late?: boolean;
  /** At the right, such as a layout switch. */
  action?: ReactNode;
  className?: string;
}) {
  const heading = (
    <div className={cn("flex items-baseline gap-2", !action && className)}>
      <h2 className={cn("font-heading text-[17px] leading-tight font-bold", late ? "text-red-700 dark:text-red-300" : "text-foreground")}>{label}</h2>
      <span className="text-[13px] tabular-nums text-muted-foreground">{count}</span>
    </div>
  );
  if (!action) return heading;
  return (
    <div className={cn("flex items-center justify-between gap-3", className)}>
      {heading}
      {action}
    </div>
  );
}
