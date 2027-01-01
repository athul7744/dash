"use client";

import { ArrowDownWideNarrow, ArrowUpDown, ArrowUpNarrowWide, type LucideIcon } from "lucide-react";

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
import type { SortOption } from "@/lib/shared/sort";

interface SortMenuProps<T extends string> {
  options: ReadonlyArray<SortOption<T>>;
  icons: Record<T, LucideIcon>;
  sort: T;
  reversed: boolean;
  onChange: (sort: T, reversed: boolean) => void;
  /** Leaves the order's name off on a phone, where the row has no room for it. */
  narrow?: boolean;
}

/**
 * A list's order control, for Tasks and Bookmarks. The button names the order, with
 * arrows that say it is an order and which way it runs. In the menu each order
 * says what it puts first, and the last row turns the current one around.
 */
export function SortMenu<T extends string>({ options, icons, sort, reversed, onChange, narrow = false }: SortMenuProps<T>) {
  const active = options.find((option) => option.value === sort) ?? options[0];
  const first = reversed ? active.reversed : active.natural;
  const label = `Sort: ${active.label}, ${first.toLowerCase()}`;
  const isDescending = (active.descending ?? false) !== reversed;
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
        <span className={cn("whitespace-nowrap sm:hidden", narrow && "hidden")}>{active.short}</span>
        <span className="hidden whitespace-nowrap sm:inline">{active.label}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[296px]">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Sort by</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={sort} onValueChange={(value) => onChange(value as T, false)}>
            {options.map((option) => {
              const Icon: LucideIcon = icons[option.value];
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
