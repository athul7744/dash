import { Eraser } from "lucide-react";

import { move } from "@/lib/shared/flourish";
import { cn } from "@/lib/shared/utils";
import { ERASER_BRUSH } from "@/lib/tracker/hour-runs";
import { splitPillRows } from "@/lib/tracker/pill-rows";
import { ActivityPillStrip } from "./ActivityPillStrip";

export interface ActivityItem {
  name: string;
  color: string;
}

interface ActivityToolbarProps {
  activities: ActivityItem[];
  active: string | null;
  onSelect: (activity: string | null) => void;
  /** How many rows the pills take on a phone. */
  phoneRows?: 1 | 2;
}

/** The brushes: an eraser, then one pill per activity. */
export function ActivityToolbar({ activities, active, onSelect, phoneRows = 2 }: ActivityToolbarProps) {
  const erasing = active === ERASER_BRUSH;
  const tall = phoneRows === 2 && splitPillRows(activities, (activity) => activity.name.length).length === 2;

  return (
    <div role="group" aria-label="Paint with" className="flex items-start gap-2">
      {/* Outside the strip, so it stays put while the pills scroll. */}
      <button
        type="button"
        onClick={(event) => {
          if (!erasing) move(event.currentTarget.firstElementChild, "rub");
          onSelect(erasing ? null : ERASER_BRUSH);
        }}
        aria-pressed={erasing}
        aria-label="Erase"
        title="Erase"
        className={cn(
          "grid h-10 w-11 shrink-0 place-items-center rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
          tall && "max-sm:h-[88px]",
          erasing ? "bg-foreground text-background" : "bg-muted text-foreground/85 hover:bg-accent hover:text-foreground",
        )}
      >
        <Eraser className="size-5" aria-hidden />
      </button>

      <ActivityPillStrip
        items={activities.map((activity) => ({ name: activity.name, colorKey: activity.color }))}
        active={active}
        onSelect={onSelect}
        phoneRows={phoneRows}
      />
    </div>
  );
}
