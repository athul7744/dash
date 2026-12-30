"use client";

/**
 * A short buzz on the actions that change something.
 *
 * The part of "feels native" that has nothing to do with looks: a native
 * checkbox answers your thumb, a web one doesn't. Kept deliberately sparse —
 * haptics stop meaning anything if everything buzzes, so this is for actions
 * that commit a change, never for navigation or opening a menu.
 *
 * `navigator.vibrate` is Android and desktop Chrome only. iOS has no API for
 * this at all, in a PWA or otherwise, so every call is a no-op there and the
 * feature has to be a bonus rather than the feedback itself — anything that
 * buzzes must also show what happened.
 */

import { still } from "@/lib/shared/motion";

/** Patterns, in milliseconds. Short enough to register as texture, not a buzz. */
const PATTERNS = {
  /** A state changed: a task ticked, a cell painted. */
  tap: 10,
  /** Something was put away and can be brought back. */
  undoable: [12, 40, 12],
  /** A refusal — nothing happened, and you should notice. */
  refused: [24, 60, 24],
} as const;

export type HapticKind = keyof typeof PATTERNS;

/** Buzz, if this device can and the user hasn't asked it not to. */
export function haptic(kind: HapticKind = "tap"): void {
  if (typeof window === "undefined" || typeof navigator.vibrate !== "function") return;
  // There is no "reduce haptics" setting to ask for. Somebody who wants less movement
  // doesn't want their phone twitching either.
  if (still()) return;
  try {
    navigator.vibrate(PATTERNS[kind] as number | number[]);
  } catch {
    /* a device that refuses is no worse off than one that can't */
  }
}
