"use client";

import { Search } from "lucide-react";

import { SearchHint } from "@/components/AppHeader";

/** Dash's search field, which opens the shared popup. It takes no press until there is one to open. */
export function HeroSearch({ onOpen }: { onOpen?: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={!onOpen}
      aria-label="Search everything"
      className="flex h-[52px] w-full items-center gap-3 rounded-full border border-input bg-field px-5 text-left text-base text-muted-foreground outline-none transition-colors enabled:hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:pr-3"
    >
      <Search className="size-[19px] shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate">Search everything</span>
      <span className="hidden sm:inline-flex">
        <SearchHint />
      </span>
    </button>
  );
}
