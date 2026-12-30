"use client";

import { move } from "@/lib/shared/flourish";
import { cn } from "@/lib/shared/utils";

interface FilterPillProps {
  label: string;
  dotClass: string;
  /** The solid colour the pill fills with while it is on. */
  fillClass: string;
  active: boolean;
  onClick: () => void;
}

/** An activity or a mood as a pill: grey with its dot, then filled with its own colour once picked. */
export function FilterPill({ label, dotClass, fillClass, active, onClick }: FilterPillProps) {
  return (
    <button
      type="button"
      onClick={(event) => {
        if (!active) move(event.currentTarget.firstElementChild, "pop");
        onClick();
      }}
      aria-pressed={active}
      className={cn(
        "relative flex h-10 shrink-0 items-center gap-2 rounded-full px-3.5 text-sm font-semibold whitespace-nowrap outline-none transition-[color,background-color,scale] active:scale-95 after:absolute after:-inset-y-0.5 after:inset-x-0 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground",
        active ? fillClass : "bg-muted text-foreground/85 hover:bg-accent hover:text-foreground",
      )}
    >
      <span className={cn("size-3 shrink-0 rounded-full", active ? "bg-current" : dotClass)} />
      {label}
    </button>
  );
}
