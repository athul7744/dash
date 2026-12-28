"use client";

import { useRef } from "react";
import type { TouchEvent } from "react";

import { DURATION } from "@/lib/shared/motion";

/** Sideways travel that counts, and what is needed to tell it from a scroll. */
const COMMIT_PX = 60;
const DECIDE_PX = 10;

const still = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/**
 * A sideways swipe with one finger: `onSwipe(1)` for the next, `onSwipe(-1)` for the
 * one before. The element follows the finger a little and what replaces it slides in.
 * Give it `touch-action: pan-y`, or the browser takes the gesture. A touch that
 * starts inside `[data-no-swipe]`, or in text being edited, is left alone.
 */
export function useSwipe(onSwipe: (step: 1 | -1) => void) {
  const touch = useRef<{ x: number; y: number; sideways: boolean } | null>(null);

  const settle = (node: HTMLElement, from: number) => {
    node.style.transform = "";
    if (still()) return;
    node.animate?.([{ transform: `translateX(${from}px)` }, { transform: "none" }], { duration: DURATION.base * 1000, easing: "ease-out" });
  };

  const drop = (event: TouchEvent<HTMLElement>) => {
    if (touch.current?.sideways) settle(event.currentTarget, 0);
    touch.current = null;
  };

  return {
    onTouchStart: (event: TouchEvent<HTMLElement>) => {
      if (event.touches.length > 1) return drop(event);
      if ((event.target as Element).closest('[data-no-swipe], [contenteditable="true"]')) return;
      touch.current = { x: event.touches[0].clientX, y: event.touches[0].clientY, sideways: false };
    },
    onTouchMove: (event: TouchEvent<HTMLElement>) => {
      const start = touch.current;
      if (!start) return;
      const dx = event.touches[0].clientX - start.x;
      const dy = event.touches[0].clientY - start.y;
      if (!start.sideways) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < DECIDE_PX) return;
        if (Math.abs(dx) < Math.abs(dy) * 1.5) {
          touch.current = null;
          return;
        }
        start.sideways = true;
      }
      if (!still()) event.currentTarget.style.transform = `translateX(${dx * 0.4}px)`;
    },
    onTouchEnd: (event: TouchEvent<HTMLElement>) => {
      const start = touch.current;
      touch.current = null;
      if (!start?.sideways) return;
      const dx = event.changedTouches[0].clientX - start.x;
      if (Math.abs(dx) < COMMIT_PX) return settle(event.currentTarget, dx * 0.4);
      const step = dx < 0 ? 1 : -1;
      onSwipe(step);
      settle(event.currentTarget, step * 56);
    },
    onTouchCancel: drop,
  };
}
