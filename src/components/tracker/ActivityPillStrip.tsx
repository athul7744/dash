"use client";

import { cn } from "@/lib/shared/utils";
import { ACTIVITY_CELL_CLASSES, getActivityDotClass } from "@/lib/tracker/activities";
import { splitPillRows } from "@/lib/tracker/pill-rows";
import { FilterPill } from "./FilterPill";

interface ActivityPillItem {
  name: string;
  colorKey: string;
}

interface ActivityPillStripProps {
  items: ActivityPillItem[];
  active: string | null;
  onSelect: (activity: string | null) => void;
  /** Rows on a phone, scrolled sideways together. Wider screens always wrap. */
  phoneRows?: 1 | 2;
  className?: string;
}

/** The activities as pills. Picking the one already picked puts it down again. */
export function ActivityPillStrip({ items, active, onSelect, phoneRows = 1, className }: ActivityPillStripProps) {
  const rows = phoneRows === 2 ? splitPillRows(items, (item) => item.name.length) : [items];

  return (
    <div
      className={cn(
        "flex min-w-0 flex-1 flex-col gap-2 overflow-x-auto overscroll-x-contain [touch-action:pan-x_pan-y] sm:flex-row sm:flex-wrap sm:overflow-visible",
        className,
      )}
    >
      {rows.map((row, index) => (
        // The rows are only a phone's; above `sm` every pill joins one wrapping line.
        <div key={index} className="flex w-max gap-2 pr-4 sm:contents">
          {row.map((item) => (
            <FilterPill
              key={item.name}
              label={item.name}
              dotClass={getActivityDotClass(item.colorKey)}
              fillClass={ACTIVITY_CELL_CLASSES[item.colorKey] ?? ACTIVITY_CELL_CLASSES.slate}
              active={active === item.name}
              onClick={() => onSelect(active === item.name ? null : item.name)}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
