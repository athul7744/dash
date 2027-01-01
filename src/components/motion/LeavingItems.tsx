"use client";

import type { CSSProperties, ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

import { DURATION, EASE } from "@/lib/shared/motion";
import { cn } from "@/lib/shared/utils";

/**
 * Fades cards out when they are deleted or filtered away, and in when they are added.
 * The rest close up at once, so a search never waits on it. The list needs `relative`.
 * What is there on arrival doesn't animate: the screen does.
 */
export function LeavingItems({ children }: { children: ReactNode }) {
  return <AnimatePresence initial={false} mode="popLayout">{children}</AnimatePresence>;
}

/** One column on a phone, then two, then three. Add a `gap-x`; the cards' bottom margins space the rest. */
export const PACKED_COLUMNS = "md:grid md:grid-cols-2 md:items-start lg:grid-cols-3";
/**
 * With `PACKED_COLUMNS`, for cards that read left to right and still close up under each other:
 * rows of one pixel, each card spanning as many as it is tall. Its items need `packAt`.
 */
export const PACKED_ROWS = "md:auto-rows-[1px] md:grid-flow-dense";
const PACKED_ITEM = "min-w-0 md:[grid-row-end:span_var(--rows,120)] md:max-lg:[grid-column-start:var(--of-two)] lg:[grid-column-start:var(--of-three)]";

/** Keeps `--rows` at the card's height with its bottom margin. The card's height never depends on it. */
function spanOwnHeight(el: HTMLDivElement | null) {
  if (!el) return;
  const observer = new ResizeObserver(([entry]) => {
    const margin = parseFloat(getComputedStyle(el).marginBottom) || 0;
    el.style.setProperty("--rows", String(Math.ceil(entry.borderBoxSize[0].blockSize + margin)));
  });
  observer.observe(el);
  return () => observer.disconnect();
}

/**
 * `place` is the item's id, for a list that keeps its place (`usePlaceOnBack`).
 * `packAt` is its number in a `PACKED_ROWS` grid. It alone picks the column, so a card
 * stays in its column as more load or heights change.
 */
export function LeavingItem({ children, className, place, packAt }: { children: ReactNode; className?: string; place?: string; packAt?: number }) {
  const reduce = useReducedMotion();
  const packed = packAt !== undefined;
  return (
    <motion.div
      ref={packed ? spanOwnHeight : undefined}
      data-place={place}
      className={cn(packed && PACKED_ITEM, className)}
      style={packed ? ({ "--of-two": (packAt % 2) + 1, "--of-three": (packAt % 3) + 1 } as CSSProperties) : undefined}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: reduce ? 0 : DURATION.base } }}
      exit={{ opacity: 0, transition: { duration: reduce ? 0 : DURATION.fast, ease: EASE.exit } }}
    >
      {children}
    </motion.div>
  );
}

/** Rows of one card, with a line between them: each folds shut as it goes. */
export function FoldingRows({ children }: { children: ReactNode }) {
  return <AnimatePresence initial={false}>{children}</AnimatePresence>;
}

/** `className` replaces the line between rows, for rows that draw their own. */
export function FoldingRow({ children, className = "border-t border-border first:border-t-0" }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={cn("overflow-hidden", className)}
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: reduce ? 0 : DURATION.base, ease: EASE.standard }}
    >
      {children}
    </motion.div>
  );
}
