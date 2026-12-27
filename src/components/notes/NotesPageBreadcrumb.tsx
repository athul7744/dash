"use client";

import { useEffect, useRef } from "react";
import { ChevronRight } from "lucide-react";

import type { PageNavEntry } from "@/hooks/use-page-nav-stack";
import { cn } from "@/lib/shared/utils";

/**
 * The path to the open page: Notes, then the pages you came through. It scrolls
 * sideways, and starts at its end so the page you are on is always in view.
 */
export function NotesPageBreadcrumb({
  stack,
  currentTitle,
  onOpenList,
  onOpenPage,
  className,
}: {
  stack: PageNavEntry[];
  currentTitle: string;
  onOpenList: () => void;
  onOpenPage: (pageId: string) => void;
  className?: string;
}) {
  const scrollRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [stack.length, currentTitle]);

  const step = "h-10 shrink-0 rounded-md outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <nav
      ref={scrollRef}
      aria-label="Path to this note"
      className={cn("flex items-center overflow-x-auto text-sm whitespace-nowrap text-muted-foreground [touch-action:pan-x]", className)}
    >
      <button type="button" onClick={onOpenList} className={step}>
        Notes
      </button>
      {stack.map((entry, index) => (
        <span key={`${entry.pageId}-${index}`} className="flex shrink-0 items-center">
          <Divider />
          <button type="button" title={entry.title} onClick={() => onOpenPage(entry.pageId)} className={cn(step, "max-w-44 truncate")}>
            {entry.title || "Untitled"}
          </button>
        </span>
      ))}
      <Divider />
      {/* Never wider than what "Notes" leaves, so a long title is cut at its end, not its start. */}
      <span aria-current="page" title={currentTitle} className="max-w-[calc(100%-4.25rem)] shrink-0 truncate font-semibold text-foreground">
        {currentTitle || "Untitled"}
      </span>
    </nav>
  );
}

function Divider() {
  return <ChevronRight aria-hidden className="mx-1.5 size-3.5 shrink-0 text-muted-foreground/60" />;
}
