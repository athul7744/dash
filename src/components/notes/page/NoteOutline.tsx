"use client";

import { useEffect, useState, type RefObject } from "react";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/shared/utils";

import type { OutlineEntry } from "./types";

/** The foot's first section, which the outline also lists. */
export const LINKED_FROM_ID = "note-linked-from";

/** Where an outline row leads: the top, one heading, or the foot. */
export type OutlineTarget = "top" | "linked-from" | OutlineEntry;

type OutlineProps = {
  title: string;
  outline: OutlineEntry[];
  linkedCount: number;
  onPick: (target: OutlineTarget) => void;
};

/** How deep a heading sits, counted from the highest one the note uses. */
function depthOf(entry: OutlineEntry, outline: OutlineEntry[]): number {
  const top = Math.min(...outline.map((heading) => heading.level));
  return Math.min(entry.level - top + entry.indentLevel, 3);
}

/** The outline as a sheet: every phone, and a desktop too narrow for the margin. */
export function NoteOutlineSheet({
  open,
  onOpenChange,
  title,
  outline,
  linkedCount,
  onPick,
}: OutlineProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const row = "flex min-h-12 w-full items-center gap-3 border-t border-border text-left font-serif text-lg outline-none transition-colors hover:text-app focus-visible:ring-2 focus-visible:ring-ring";
  const pick = (target: OutlineTarget) => {
    onOpenChange(false);
    onPick(target);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="grid-rows-[auto_minmax(0,1fr)] max-sm:overflow-hidden sm:max-h-[85dvh]">
        <DialogTitle>In this note</DialogTitle>
        <DialogDescription className="sr-only">Go to a part of this note.</DialogDescription>
        <div className="-mx-1 min-h-0 overflow-y-auto overscroll-contain px-1">
          <button type="button" onClick={() => pick("top")} className={row}>
            <span className="min-w-0 flex-1 truncate">{title}</span>
            <span className="font-sans text-[13px] font-medium text-muted-foreground">Top</span>
          </button>
          {outline.map((entry, index) => (
            <button key={`${entry.blockId}-${index}`} type="button" onClick={() => pick(entry)} className={row} style={{ paddingLeft: depthOf(entry, outline) * 16 }}>
              <span className="min-w-0 flex-1 truncate">{entry.text}</span>
            </button>
          ))}
          {linkedCount > 0 ? (
            <button type="button" onClick={() => pick("linked-from")} className={row}>
              <span className="min-w-0 flex-1">Linked from</span>
              <span className="font-sans text-[13px] font-medium text-muted-foreground tabular-nums">{linkedCount}</span>
            </button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** How far below the scroller's top edge a heading still counts as being read. */
const READING_LINE = 96;

/**
 * Which of the outline's headings is being read. They are found in the page rather
 * than asked of the editor, so following the scroll never touches it, and by their
 * block, since a heading just typed is in the page before it is in the outline.
 */
function useCurrentHeading(scrollRef: RefObject<HTMLElement | null>, outline: OutlineEntry[]): number {
  const [current, setCurrent] = useState(-1);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || outline.length === 0) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const line = scroller.getBoundingClientRect().top + READING_LINE;
      setCurrent(outline.findLastIndex(({ blockId }) => {
        const heading = scroller.querySelector(`.note-sheet [data-block-id="${blockId}"]`);
        return heading !== null && heading.getBoundingClientRect().top <= line;
      }));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    schedule();
    scroller.addEventListener("scroll", schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", schedule);
    };
  }, [scrollRef, outline]);

  return outline.length === 0 ? -1 : current;
}

/** The outline in the note's right margin, on a desktop with room for it. */
export function NoteOutlineMargin({
  outline,
  linkedCount,
  onPick,
  scrollRef,
  className,
}: Omit<OutlineProps, "title"> & { scrollRef: RefObject<HTMLElement | null>; className?: string }) {
  const current = useCurrentHeading(scrollRef, outline);
  if (outline.length === 0 && linkedCount === 0) return null;

  const row = "block min-h-[34px] w-full truncate rounded-md py-1.5 text-left font-serif text-[15px] leading-snug outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <nav aria-label="In this note" className={cn("sticky top-6 max-h-[calc(100dvh-10rem)] w-[190px] shrink-0 overflow-y-auto", className)}>
      <p className="mb-1.5 text-[13px] font-medium text-muted-foreground">In this note</p>
      {outline.map((entry, index) => (
        <button
          key={`${entry.blockId}-${index}`}
          type="button"
          title={entry.text}
          aria-current={index === current ? "location" : undefined}
          onClick={() => onPick(entry)}
          className={cn(row, index === current ? "font-semibold text-app" : "text-muted-foreground")}
          style={{ paddingLeft: depthOf(entry, outline) * 12 }}
        >
          {entry.text}
        </button>
      ))}
      {linkedCount > 0 ? (
        <button type="button" onClick={() => onPick("linked-from")} className={cn(row, "text-muted-foreground")}>
          Linked from <span className="font-sans text-[13px] tabular-nums">{linkedCount}</span>
        </button>
      ) : null}
    </nav>
  );
}
