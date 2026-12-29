"use client";

import { motion, useReducedMotion } from "motion/react";

import { EASE } from "@/lib/shared/motion";

/**
 * The face a picked mood wears: a frown at the low end (`good` 0) to a grin at the
 * high end (1), whatever moods someone has set up. `draw` it only when just picked.
 */
export function MoodFace({ good, draw }: { good: number; draw: boolean }) {
  const drawn = !useReducedMotion() && draw;
  const bend = -4.5 + good * 11;
  const y = 15.5 - bend * 0.25;
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="rgb(0 0 0 / 0.75)" strokeWidth="2.2" strokeLinecap="round" aria-hidden className="size-7">
      {[8.4, 15.6].map((x) => (
        <motion.path key={x} d={`M${x} 8.6v1.6`} initial={drawn ? { scaleY: 0 } : false} animate={{ scaleY: 1 }} transition={{ duration: 0.18, ease: EASE.standard }} />
      ))}
      <motion.path
        d={`M7 ${y}Q12 ${y + bend} 17 ${y}`}
        initial={drawn ? { pathLength: 0 } : false}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.32, ease: EASE.standard, delay: 0.1 }}
      />
    </svg>
  );
}
