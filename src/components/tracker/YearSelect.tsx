"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/shared/utils";

interface YearSelectProps {
  years: readonly number[];
  value: number;
  onChange: (year: number) => void;
  className?: string;
}

/** Which year, as an outlined pill at the head of the tracker's year views. */
export function YearSelect({ years, value, onChange, className }: YearSelectProps) {
  return (
    <Select
      value={value}
      onValueChange={(next: number | null) => {
        if (next != null) onChange(parseInt(String(next), 10));
      }}
    >
      <SelectTrigger
        aria-label={`${value}, choose a year`}
        className={cn(
          "relative shrink-0 rounded-full border-input bg-transparent px-3.5 font-heading text-base font-bold after:absolute after:-inset-y-0.5 after:inset-x-0 data-[size=default]:h-10 max-sm:text-base max-sm:data-[size=default]:h-10 dark:bg-transparent dark:hover:bg-accent",
          className,
        )}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {years.map((year) => (
          <SelectItem key={year} value={year}>
            {year}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
