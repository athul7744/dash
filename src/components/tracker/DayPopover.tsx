"use client";

import { forwardRef } from "react";
import { X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { format } from "date-fns";
import { popoverPresence } from "@/lib/shared/motion";
import { cn } from "@/lib/shared/utils";
import { SpriteIcon } from "@/components/notes/SpriteIcon";
import { Button } from "@/components/ui/button";
import { TagColorMark } from "@/components/tags/TagColorMark";
import { useAllTags } from "@/hooks/use-tags";
import type { Highlight } from "@/lib/highlights/highlights";
import { tagColors } from "@/lib/tasks/colors";

interface ActivityEntry {
  name: string;
  count: number;
  hex: string;
}

interface DayPopoverProps {
  day: Date;
  position: { x: number; y: number };
  activities: ActivityEntry[];
  totalHours: number;
  onClose: () => void;
  onEditDay?: () => void;
  /** Optional header content between title and activity list (e.g. rating badge) */
  header?: React.ReactNode;
  /** Show mini progress bars next to hours (activity grid style) */
  showBars?: boolean;
  /** Highlights on this day, shown under the title before the day's detail. */
  highlights?: Highlight[];
}

export const DayPopover = forwardRef<HTMLDivElement, DayPopoverProps>(
  function DayPopover({ day, position, activities, totalHours, onClose, onEditDay, header, showBars, highlights }, ref) {
    const reduce = useReducedMotion();
    const { tags: allTags } = useAllTags();
    return (
      <motion.div
        ref={ref}
        variants={reduce ? undefined : popoverPresence}
        initial={reduce ? false : "initial"}
        animate={reduce ? {} : "animate"}
        exit={reduce ? {} : "exit"}
        className="fixed z-50 w-[240px] rounded-[18px] border border-border bg-popover shadow-lg"
        style={{ top: position.y, left: position.x }}
      >
        {/* Header */}
        <div className="flex items-center justify-between py-1 pr-1 pl-4">
          <span className="font-heading text-[17px] font-bold text-foreground">{format(day, "EEE d MMM")}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-11 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:size-9"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        {/* Optional header content (e.g. rating) */}
        {header && <div className="px-4 pb-2.5">{header}</div>}

        {/* Highlights marked on this day — why the cell wears a dot. */}
        {highlights && highlights.length > 0 ? (
          <div className="space-y-1.5 px-4 pb-2.5">
            {highlights.map((event) => {
              // A waypoint's mark is its tag colours; untagged, it stays muted.
              const colors = tagColors(event.tagIds, allTags);
              return (
                <div key={event.id} className="flex items-center gap-2 text-sm text-foreground">
                  {event.emoji ? (
                    <SpriteIcon name={event.emoji} size={13} />
                  ) : colors.length > 0 ? (
                    <TagColorMark colors={colors} size={9} />
                  ) : (
                    <span className="h-2 w-2 shrink-0 rounded-[3px] bg-muted-foreground/40" />
                  )}
                  <span className="min-w-0 flex-1 truncate">{event.title}</span>
                </div>
              );
            })}
          </div>
        ) : null}

        {/* Activity breakdown */}
        {totalHours > 0 && (
          <div className={cn("space-y-1.5 px-4 pb-3", header && "border-t border-border pt-2")}>
            <span className="text-xs text-muted-foreground">{totalHours}h tracked</span>
            <div className="max-h-[120px] overflow-y-auto space-y-1.5">
              {activities.map((a) => (
                <div key={a.name} className="flex items-center gap-2 text-sm">
                  <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: a.hex }} />
                  <span className="text-foreground flex-1 truncate">{a.name}</span>
                  <span className="text-muted-foreground font-medium">{a.count}h</span>
                  {showBars && (
                    <div className="w-12 h-1.5 rounded-full bg-muted overflow-hidden">
                      <div className="h-full rounded-full" style={{ backgroundColor: a.hex, width: `${(a.count / 24) * 100}%` }} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Edit button */}
        {onEditDay && (
          <div className="border-t border-border p-2">
            <Button variant="secondary" onClick={onEditDay} className="w-full">
              Open day
            </Button>
          </div>
        )}
      </motion.div>
    );
  }
);
