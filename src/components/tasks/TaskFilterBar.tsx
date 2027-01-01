"use client";

import { useRef } from "react";
import { ArrowDownAZ, CalendarClock, Clock, Flag, X } from "lucide-react";

import { cn } from "@/lib/shared/utils";
import { TagFilterButton } from "@/components/tags/TagFilterButton";
import { SortMenu } from "@/components/shell/SortMenu";
import { useScrollAffordance } from "@/hooks/use-scroll-affordance";
import { getTagColorClasses } from "@/lib/tasks/colors";
import type { Tag } from "@/lib/powersync/AppSchema";
import { TASK_SORT_OPTIONS, type TaskSort } from "@/lib/tasks/tasks";

const SORT_ICONS = { due: CalendarClock, priority: Flag, created: Clock, title: ArrowDownAZ };

const STATE_PILLS = ["pending", "completed", "trashed"] as const;
const PRIORITY_PILLS = ["low", "medium", "high", "urgent"] as const;

const STATE_ACTIVE: Record<(typeof STATE_PILLS)[number], string> = {
  pending: "bg-app text-on-app",
  completed: "bg-emerald-100 text-emerald-700 dark:bg-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-700",
  trashed: "bg-rose-100 text-rose-700 dark:bg-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-700",
};

const PRIORITY_ACTIVE: Record<(typeof PRIORITY_PILLS)[number], string> = {
  low: "bg-sky-100 text-sky-700 dark:bg-sky-800 dark:text-sky-200 border border-sky-200 dark:border-sky-700",
  medium: "bg-amber-100 text-amber-700 dark:bg-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-700",
  high: "bg-orange-100 text-orange-700 dark:bg-orange-800 dark:text-orange-200 border border-orange-200 dark:border-orange-700",
  urgent: "bg-red-100 text-red-700 dark:bg-red-800 dark:text-red-200 border border-red-200 dark:border-red-700",
};

const PILL_BASE = "relative h-[38px] px-[15px] font-heading text-[15px] leading-none font-semibold rounded-full transition-colors capitalize shrink-0 flex items-center gap-1.5 outline-none after:absolute after:inset-x-0 after:-inset-y-[3px] focus-visible:ring-2 focus-visible:ring-ring";
const PILL_IDLE = "bg-muted text-muted-foreground hover:text-foreground hover:bg-accent border border-transparent";

interface TaskFilterBarProps {
  filterStates: string[];
  onFilterStatesChange: (next: string[]) => void;
  filterPriorities: string[];
  onFilterPrioritiesChange: (next: string[]) => void;
  filterTags: string[];
  onFilterTagsChange: (next: string[]) => void;
  allTags: Tag[];
  sort: TaskSort;
  sortReversed: boolean;
  onSortChange: (next: TaskSort, reversed: boolean) => void;
}

/**
 * The tasks list's filter row: scrolling state/priority/tag pills, with the tag
 * filter and the sort menu held at the right edge, where scrolling can't carry
 * them out of reach. Those two are square and ringed so they read as tools, not
 * as more filters.
 */
export function TaskFilterBar({
  filterStates,
  onFilterStatesChange,
  filterPriorities,
  onFilterPrioritiesChange,
  filterTags,
  onFilterTagsChange,
  allTags,
  sort,
  sortReversed,
  onSortChange,
}: TaskFilterBarProps) {
  const toggleState = (state: string) => {
    onFilterStatesChange(
      filterStates.includes(state) ? filterStates.filter((s) => s !== state) : [...filterStates, state]
    );
  };

  const togglePriority = (priority: string) => {
    onFilterPrioritiesChange(
      filterPriorities.includes(priority)
        ? filterPriorities.filter((p) => p !== priority)
        : [...filterPriorities, priority]
    );
  };

  // Active filters first, so what is narrowing the list is what you see without
  // scrolling. Within a group the order is the group's own.
  const pills = [
    ...STATE_PILLS.map((state) => ({
      id: `state-${state}`,
      label: state as string,
      isActive: filterStates.includes(state),
      activeClass: STATE_ACTIVE[state],
      onClick: () => toggleState(state),
      removable: false,
    })),
    ...PRIORITY_PILLS.map((priority) => ({
      id: `priority-${priority}`,
      label: priority as string,
      isActive: filterPriorities.includes(priority),
      activeClass: PRIORITY_ACTIVE[priority],
      onClick: () => togglePriority(priority),
      removable: false,
    })),
    ...filterTags.flatMap((tagId) => {
      const tag = allTags.find((candidate) => candidate.id === tagId);
      // A tag row can carry a null name; the pill renders blank for it, as before.
      if (!tag) return [];
      return [{
        id: `tag-${tag.id}`,
        label: tag.name ?? "",
        isActive: true,
        activeClass: getTagColorClasses(tag.color || "slate"),
        onClick: () => onFilterTagsChange(filterTags.filter((id) => id !== tag.id)),
        removable: true,
      }];
    }),
  ].sort((a, b) => Number(b.isActive) - Number(a.isActive));

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  useScrollAffordance(scrollerRef, pills.length);

  return (
    <div className="-my-1.5 flex items-stretch sm:gap-4">
      <div
        ref={scrollerRef}
        role="group"
        aria-label="Filters"
        className="pill-scroller flex min-w-0 flex-1 items-center gap-[7px] overflow-x-auto py-1.5 max-sm:-ml-4 max-sm:pr-3 max-sm:pl-4 sm:gap-2"
      >
        {pills.map((pill) => (
          <button
            key={pill.id}
            type="button"
            aria-pressed={pill.isActive}
            onClick={pill.onClick}
            className={cn(PILL_BASE, pill.isActive ? pill.activeClass : PILL_IDLE)}
          >
            {pill.label}
            {pill.removable ? <X className="h-3.5 w-3.5 ml-0.5 opacity-70" /> : null}
          </button>
        ))}
      </div>

      {/* A sibling, not an overlay: on top of the row, the last pills would end up
          underneath it with no further scroll left to bring them out. */}
      <div className="flex shrink-0 items-center gap-[7px] bg-background py-1.5 max-sm:border-l max-sm:border-border max-sm:pl-[7px] sm:gap-2">
        <TagFilterButton selectedTagIds={filterTags} onChange={onFilterTagsChange} summary="count" />

        <SortMenu options={TASK_SORT_OPTIONS} icons={SORT_ICONS} sort={sort} reversed={sortReversed} onChange={onSortChange} />
      </div>
    </div>
  );
}
