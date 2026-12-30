"use client";

import { useEffect, useRef, type RefObject } from "react";
import Link from "next/link";
import { ChevronRight, Network, Search } from "lucide-react";

import { cn } from "@/lib/shared/utils";
import { getTagColorClasses, getTagDotClass } from "@/lib/tasks/colors";

import type { TagDirectoryEntry } from "./types";

/** The list's controls: find or create a note, and narrow by tag. */
export function NotesListBar({
  searchTriggerRef,
  isSearchOpen,
  onOpenSearch,
  tags,
  selectedTagId,
  onSelectTag,
}: {
  /** What the search popup opens from. */
  searchTriggerRef: RefObject<HTMLButtonElement | null>;
  isSearchOpen: boolean;
  onOpenSearch: () => void;
  tags: TagDirectoryEntry[];
  selectedTagId: string | null;
  onSelectTag: (tagId: string | null) => void;
}) {
  return (
    <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-2 gap-y-2.5 sm:flex-nowrap sm:gap-x-4">
      <button
        ref={searchTriggerRef}
        type="button"
        onClick={onOpenSearch}
        aria-label="Search or create notes"
        aria-expanded={isSearchOpen}
        className="flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-input bg-field px-4 text-left text-base text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:h-10 sm:flex-none sm:basis-60 sm:text-sm"
      >
        <Search className="size-[18px] shrink-0 sm:size-4" aria-hidden />
        <span className="truncate">Search or create notes</span>
      </button>
      {/* A desktop has Graph in its header. */}
      <Link
        href="/graph"
        aria-label="Open graph view"
        title="Graph"
        className="grid size-12 shrink-0 place-items-center rounded-full border border-input text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:hidden"
      >
        <Network className="size-5" aria-hidden />
      </Link>
      <TagStrip tags={tags} selectedTagId={selectedTagId} onSelectTag={onSelectTag} />
    </div>
  );
}

function TagStrip({ tags, selectedTagId, onSelectTag }: { tags: TagDirectoryEntry[]; selectedTagId: string | null; onSelectTag: (tagId: string | null) => void }) {
  const stripRef = useRef<HTMLDivElement>(null);
  // The chosen tag leads, so it is still in sight when the strip is scrolled back.
  const ordered = [...tags].sort((a, b) => Number(b.id === selectedTagId) - Number(a.id === selectedTagId));

  useEffect(() => {
    if (selectedTagId) stripRef.current?.scrollTo?.({ left: 0, behavior: "smooth" });
  }, [selectedTagId]);

  return (
    <div
      ref={stripRef}
      role="group"
      aria-label="Filter by tag"
      className="-mx-4 flex min-w-0 items-center gap-1 overflow-x-auto px-4 [scrollbar-width:none] [touch-action:pan-x] max-sm:-my-1 max-sm:w-[calc(100%+2rem)] sm:mx-0 sm:flex-1 sm:px-1"
    >
      {ordered.map((tag) => {
        const active = tag.id === selectedTagId;
        return (
          <button
            key={tag.id}
            type="button"
            aria-pressed={active}
            onClick={() => onSelectTag(active ? null : tag.id)}
            className={cn(
              "relative flex h-[38px] shrink-0 items-center gap-2 rounded-full px-2.5 text-sm font-medium first:max-sm:-ml-2.5 whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-sm:after:absolute max-sm:after:-inset-y-[3px] max-sm:after:inset-x-0 sm:h-[34px]",
              active ? cn(getTagColorClasses(tag.color), "first:max-sm:ml-0") : "text-foreground/80 hover:bg-accent",
            )}
          >
            <span className={cn("size-[9px] rounded-full", getTagDotClass(tag.color))} aria-hidden />
            {tag.name}
            <span className="tabular-nums opacity-60">{tag.pages.length}</span>
          </button>
        );
      })}
      <Link
        href="/tags"
        className="flex h-11 shrink-0 items-center gap-0.5 rounded-full px-2.5 text-sm font-medium text-muted-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        All tags
        <ChevronRight className="size-4" aria-hidden />
      </Link>
    </div>
  );
}
