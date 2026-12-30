"use client";

import { useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";

import { EDITOR_MENU_ACTION } from "@/components/notes/editor/menu-position";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/shared/utils";

/** A choice in a query's settings, closed: a pill that says what is chosen. */
export const QUERY_PILL =
  "inline-flex h-11 max-w-full min-w-0 items-center gap-1.5 rounded-full border border-input bg-field px-3.5 text-sm font-medium text-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:h-8 sm:px-3 [&_svg]:size-4 [&_svg]:shrink-0";

export type QueryMenuItem = { value: string; name: string; /** Drawn in place of the name. */ content?: ReactNode; icon?: ReactNode };

/** The one menu every choice in a query opens. With `multiple` it stays open, and a press takes a choice back. */
export function QueryMenu({
  label,
  items,
  selected,
  onPick,
  multiple = false,
  searchable = false,
  empty = "Nothing to choose from",
  align = "start",
  triggerClassName = QUERY_PILL,
  chevron = true,
  footer,
  children,
}: {
  label: string;
  items: QueryMenuItem[];
  selected: string[];
  onPick: (value: string) => void;
  multiple?: boolean;
  searchable?: boolean;
  empty?: string;
  align?: "start" | "end";
  triggerClassName?: string;
  chevron?: boolean;
  /** What else can be done, given what is searched for. */
  footer?: (search: string, close: () => void) => ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const shown = items.filter((item) => item.name.toLowerCase().includes(search.trim().toLowerCase()));

  const change = (next: boolean) => {
    setOpen(next);
    if (!next) setSearch("");
  };

  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger aria-label={label} title={label} className={triggerClassName}>
        {children}
        {chevron ? <ChevronDown className="text-muted-foreground" aria-hidden /> : null}
      </PopoverTrigger>
      <PopoverContent align={align} className="w-60 gap-0 p-1.5">
        {searchable ? (
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search"
            aria-label={`Search: ${label}`}
            className="mb-1.5 h-11 px-3.5 text-base sm:h-9 sm:text-sm"
          />
        ) : null}
        <div role="listbox" aria-label={label} aria-multiselectable={multiple || undefined} className="max-h-64 overflow-y-auto overscroll-contain">
          {shown.map((item) => {
            const isOn = selected.includes(item.value);
            return (
              <button
                key={item.value}
                type="button"
                role="option"
                aria-selected={isOn}
                onClick={() => {
                  onPick(item.value);
                  if (!multiple) change(false);
                }}
                className={cn(EDITOR_MENU_ACTION, isOn && "font-medium")}
              >
                {item.icon}
                <span className="min-w-0 truncate">{item.content ?? item.name}</span>
                {isOn ? <Check className="ml-auto text-app" aria-hidden /> : null}
              </button>
            );
          })}
          {shown.length === 0 ? <p className="px-2 py-3 text-sm text-muted-foreground">{empty}</p> : null}
        </div>
        {footer?.(search.trim(), () => change(false))}
      </PopoverContent>
    </Popover>
  );
}
