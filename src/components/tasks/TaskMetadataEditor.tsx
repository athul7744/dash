"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Calendar as CalendarIcon } from "lucide-react";

import { Calendar } from "@/components/ui/calendar";
import { Picker, PickerContent, PickerTrigger } from "@/components/ui/picker";
import { DueTimeRow } from "@/components/tasks/DueTimeRow";
import { TagSelector } from "@/components/tags/TagSelector";
import { cn } from "@/lib/shared/utils";
import { dueTime, withDueTime } from "@/lib/tasks/due-time";
import { getDueDateInfo } from "@/lib/tasks/tasks";

interface TaskMetadataEditorProps {
  dueDate: Date | undefined;
  onDueDateChange: (date: Date | undefined) => void;
  selectedTagIds: string[];
  onSelectedTagIdsChange: (tagIds: string[]) => void;
  density?: "compact" | "default";
  dueDateFormat?: string;
  className?: string;
  selectedTagsClassName?: string;
  /** When false, the tag control is omitted (the card renders it elsewhere). */
  showTags?: boolean;
  /** A done task isn't overdue — suppress the due-urgency badge when completed. */
  completed?: boolean;
}

const VARIANTS = {
  compact: {
    row: "",
    dueTrigger: "h-7 -ml-1.5 px-1.5 text-sm font-medium",
  },
  default: {
    row: "mt-4",
    dueTrigger: "h-9 px-2 text-sm font-medium",
  },
} as const;

/**
 * In a narrow `@container/card`, such as a desktop column, the date and its badge
 * don't both fit beside the tags. Today keeps the badge, which can hold a time;
 * any other day keeps the date, red once it has passed.
 */
export function TaskMetadataEditor({
  dueDate,
  onDueDateChange,
  selectedTagIds,
  onSelectedTagIdsChange,
  density = "compact",
  dueDateFormat = "PPP",
  className,
  showTags = true,
  completed = false,
}: TaskMetadataEditorProps) {
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);

  const variant = VARIANTS[density];
  const dueDateInfo = getDueDateInfo(dueDate);
  const showDueBadge = dueDateInfo.show && !completed;
  const time = dueTime(dueDate);

  return (
    <>
      <div className={cn("flex flex-wrap items-center gap-2", variant.row, className)}>
        <Picker open={isCalendarOpen} onOpenChange={setIsCalendarOpen}>
          <PickerTrigger
            className={cn(
              "relative flex shrink-0 items-center rounded-lg leading-none whitespace-nowrap outline-none transition-colors after:absolute after:inset-x-0 after:-inset-y-2 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
              variant.dueTrigger,
              !dueDate && "text-muted-foreground",
              showDueBadge && dueDateInfo.when === "today" && "@max-[275px]/card:hidden",
              showDueBadge && dueDateInfo.when === "overdue" && "@max-[275px]/card:text-red-700 dark:@max-[275px]/card:text-red-300",
            )}
          >
            <CalendarIcon className="mr-1.5 size-[15px] shrink-0 text-muted-foreground @max-[290px]/card:hidden" aria-hidden />
            {dueDate ? `${format(dueDate, dueDateFormat)}${time && !(showDueBadge && dueDateInfo.when === "today") ? `, ${time}` : ""}` : <span>Pick a date</span>}
          </PickerTrigger>
          <PickerContent title="Due date" className="w-auto p-0">
            <Calendar
              mode="single"
              selected={dueDate}
              clearable
              onSelect={(date) => {
                onDueDateChange(date && withDueTime(date, time));
                setIsCalendarOpen(false);
              }}
              initialFocus
            />
            <DueTimeRow time={time} onChange={(next) => onDueDateChange(withDueTime(dueDate ?? new Date(), next))} />
          </PickerContent>
        </Picker>

        {showDueBadge && (
          <button
            type="button"
            onClick={() => setIsCalendarOpen(true)}
            className={cn(
              "relative inline-flex shrink-0 cursor-pointer items-center rounded-[7px] px-2 py-1 text-xs leading-[1.2] font-semibold whitespace-nowrap outline-none transition-opacity after:absolute after:inset-x-0 after:-inset-y-2.5 hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring",
              dueDateInfo.bg,
              dueDateInfo.text,
              dueDateInfo.when !== "today" && "@max-[275px]/card:hidden",
            )}
          >
            {dueDateInfo.label}
          </button>
        )}

        {showTags && (
          <TagSelector
            selectedTagIds={selectedTagIds}
            onSelectedTagIdsChange={onSelectedTagIdsChange}
            density={density}
            triggerLabel="Tag"
          />
        )}
      </div>
    </>
  );
}