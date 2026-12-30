"use client";

import { ArrowDownAZ, ArrowDownWideNarrow, ArrowUpDown, ArrowUpNarrowWide, CalendarClock, Clock, Flag, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/shared/utils";
import { TOOL_BUTTON_CLASS } from "@/components/ui/tool-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TASK_SORT_OPTIONS, type TaskSort } from "@/lib/tasks/tasks";

const SORT_ICONS: Record<TaskSort, LucideIcon> = {
  due: CalendarClock,
  priority: Flag,
  created: Clock,
  title: ArrowDownAZ,
};

interface TaskSortMenuProps {
  sort: TaskSort;
  reversed: boolean;
  onChange: (sort: TaskSort, reversed: boolean) => void;
}

/**
 * The list's order control. The button names the order at every width, with
 * arrows that say it is an order and which way it runs. In the menu each order
 * says what it puts first, and the last row turns the current one around.
 */
export function TaskSortMenu({ sort, reversed, onChange }: TaskSortMenuProps) {
  const active = TASK_SORT_OPTIONS.find((option) => option.value === sort) ?? TASK_SORT_OPTIONS[0];
  const first = reversed ? active.reversed : active.natural;
  const label = `Sort: ${active.label}, ${first.toLowerCase()}`;
  // Urgent and new things are the high end, so those two run downwards.
  const isDescending = (sort === "priority" || sort === "created") !== reversed;
  const DirectionIcon = isDescending ? ArrowDownWideNarrow : ArrowUpNarrowWide;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label}
        title={label}
        className={cn(
          TOOL_BUTTON_CLASS,
          "relative text-foreground after:absolute after:inset-x-0 after:-inset-y-0.5 hover:bg-accent"
        )}
      >
        <DirectionIcon className="size-4 text-muted-foreground" />
        <span className="whitespace-nowrap sm:hidden">{active.short}</span>
        <span className="hidden whitespace-nowrap sm:inline">{active.label}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[296px]">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Sort by</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={sort} onValueChange={(value) => onChange(value as TaskSort, false)}>
            {TASK_SORT_OPTIONS.map((option) => {
              const Icon = SORT_ICONS[option.value];
              return (
                <DropdownMenuRadioItem key={option.value} value={option.value} closeOnClick>
                  <Icon className="text-muted-foreground" />
                  {option.label}
                  <span className="ml-auto text-[13px] text-muted-foreground">
                    {option.value === sort ? first : option.natural}
                  </span>
                </DropdownMenuRadioItem>
              );
            })}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="pr-9" onClick={() => onChange(sort, !reversed)}>
          <ArrowUpDown className="text-muted-foreground" />
          Reverse
          <span className="ml-auto text-[13px] text-muted-foreground">{reversed ? active.natural : active.reversed}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
