"use client";

import type { ReactNode } from "react";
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

/** `place` is the item's id, for a list that keeps its place (`usePlaceOnBack`). */
export function LeavingItem({ children, className, place }: { children: ReactNode; className?: string; place?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      data-place={place}
      className={className}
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
