"use client";

import { useRef, useState, type PointerEvent, type MouseEvent } from "react";
import { animate, useMotionValue, useReducedMotion } from "motion/react";

import { SPRING_SOFT } from "@/lib/shared/motion";

/** Let go past this and the action runs. */
const SWIPE_COMMIT_PX = 96;
const SWIPE_MAX_PX = 180;
/** How far a finger wanders before the gesture is read as a swipe or a scroll. */
const SWIPE_SLOP_PX = 10;
const CLICK_AFTER_MS = 300;
const PHONE = "(max-width: 639px)";
/**
 * What answers to a drag in its own right. An editable title counts only while it
 * is being edited. Buttons and links don't: they fill half a card, the side a
 * thumb starts from included, and a swipe never presses what it started on.
 */
const OWN_GESTURE = "input, textarea, select, [data-no-swipe]";

/** Whether something between the finger and the card has gestures of its own. */
function hasOwnGesture(target: Element, card: Element): boolean {
  // Menus are portalled out of the card but their events still bubble to it.
  if (!card.contains(target)) return true;
  const control = target.closest(OWN_GESTURE);
  if (control && card.contains(control)) return true;
  for (let el: Element | null = target; el && el !== card; el = el.parentElement) {
    if (el.contains(document.activeElement) && el.matches("[contenteditable='true']")) return true;
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
}

/**
 * Swipe a card to the right to act on it, on a phone's touch screen only. It is a
 * shortcut: the action needs a button of its own too.
 *
 * Put `handlers` and `style={{ x }}` on the card with `touch-action: pan-y`. The
 * browser then keeps vertical scrolling for itself, and cancels the pointer when
 * it takes one.
 */
export function useSwipeAction(enabled: boolean, onSwipe: () => void) {
  const x = useMotionValue(0);
  const reduce = useReducedMotion();
  const gesture = useRef<{ id: number; x: number; y: number; swiping: boolean } | null>(null);
  const swiped = useRef(false);
  const [swiping, setSwiping] = useState(false);

  const end = () => {
    const wasSwiping = gesture.current?.swiping;
    gesture.current = null;
    if (!wasSwiping) return;
    if (reduce) {
      x.set(0);
      setSwiping(false);
    } else {
      void animate(x, 0, SPRING_SOFT).then(() => { if (!gesture.current?.swiping) setSwiping(false); });
    }
  };

  return {
    x,
    /** The card is off its place, so what lies behind it shows. */
    swiping,
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        swiped.current = false;
        // A second finger is a pinch. A first finger means the last gesture ended
        // where this card couldn't hear it.
        if (gesture.current) {
          end();
          if (!e.isPrimary) return;
        }
        if (!enabled || e.pointerType !== "touch" || !window.matchMedia(PHONE).matches) return;
        if (hasOwnGesture(e.target as Element, e.currentTarget)) return;
        gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, swiping: false };
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        const start = gesture.current;
        if (!start || start.id !== e.pointerId) return;
        const dx = e.clientX - start.x;
        const dy = Math.abs(e.clientY - start.y);
        if (!start.swiping) {
          if (Math.max(Math.abs(dx), dy) < SWIPE_SLOP_PX) return;
          if (dx <= dy) {
            gesture.current = null;
            return;
          }
          start.swiping = true;
          swiped.current = true;
          setSwiping(true);
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }
        x.stop();
        x.set(Math.max(0, Math.min(SWIPE_MAX_PX, dx)));
      },
      onPointerUp: (e: PointerEvent<HTMLElement>) => {
        const start = gesture.current;
        if (!start || start.id !== e.pointerId) return;
        const commit = start.swiping && e.clientX - start.x > SWIPE_COMMIT_PX;
        end();
        // Only the click this release causes; a later one is somebody's own.
        setTimeout(() => { swiped.current = false; }, CLICK_AFTER_MS);
        if (commit) onSwipe();
      },
      onPointerCancel: end,
      // Letting go must not also press what is under the finger.
      onClickCapture: (e: MouseEvent<HTMLElement>) => {
        if (!swiped.current) return;
        swiped.current = false;
        e.preventDefault();
        e.stopPropagation();
      },
    },
  };
}
