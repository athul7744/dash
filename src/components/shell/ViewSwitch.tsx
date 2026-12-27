"use client";

import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/shared/utils";

/** Picks a list's layout. Icons alone on a phone, named beside them above it. */
export function ViewSwitch<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string; icon: LucideIcon }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex shrink-0 items-center gap-0.5 rounded-full bg-secondary p-[3px]">
      {options.map(({ value: option, label: name, icon: Icon }) => (
        <button
          key={option}
          type="button"
          onClick={() => onChange(option)}
          aria-pressed={option === value}
          aria-label={name}
          title={name}
          className={cn(
            "relative flex h-[34px] items-center justify-center gap-1.5 rounded-full px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring max-sm:w-11 max-sm:after:absolute max-sm:after:inset-x-0 max-sm:after:-inset-y-[5px] sm:h-[30px]",
            option === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="size-4" aria-hidden />
          <span className="max-sm:hidden">{name}</span>
        </button>
      ))}
    </div>
  );
}
