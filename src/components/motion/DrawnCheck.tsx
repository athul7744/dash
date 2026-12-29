"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";

import { EASE } from "@/lib/shared/motion";

/** A tick that draws itself when it is made. One already there on arrival just shows. */
export function DrawnCheck({ on, className, strokeWidth = 3.4 }: { on: boolean; className?: string; strokeWidth?: number }) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {on ? (
        <motion.svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className} exit={{ opacity: 0, transition: { duration: reduce ? 0 : 0.12 } }}>
          <motion.path
            d="M4 12.5l5.2 5L20 6.5"
            initial={reduce ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.28, ease: EASE.standard, delay: 0.06 }}
          />
        </motion.svg>
      ) : null}
    </AnimatePresence>
  );
}
