"use client";

import { useRef } from "react";
import type { MouseEvent, PointerEvent } from "react";

import { hourAtPoint, hoursBetween, strokeInk } from "@/lib/tracker/hour-runs";

interface Stroke {
  pointerId: number;
  /** The element the stroke began in, which holds the pointer. */
  area: HTMLElement;
  ink: string | null;
  last: number | null;
  /** A touch that may still turn into a scroll: the hour it would paint if it does not. */
  held: number | null;
  painted: Set<number>;
}

interface HourPaintingOptions {
  brush: string | null | undefined;
  activityAt: (day: Date, hour: number) => string | undefined;
  /** Fill one hour, or clear it with null. */
  onPaint: (day: Date, hour: number, ink: string | null) => void;
  /** Before the first hour of each stroke, tap or key press. */
  onStroke?: () => void;
}

interface HourAreaOptions {
  /** Hours side by side in one row of the area. */
  perRow: number;
  /**
   * Hold a touch until it moves along the hours or lifts. For an area the page can
   * be scrolled from (`touch-action: pan-y`), where the first contact may be the
   * start of a scroll and must not leave a mark.
   */
  holdTouch?: boolean;
  /** The hours the area holds, when it isn't the whole day: where they start, and how many. */
  from?: number;
  count?: number;
}

/**
 * Painting hours by drag, tap or key.
 *
 * `bind(day, …)` gives the handlers for the element holding that day's hours. The
 * pointer is captured there, so a stroke belongs to the day it began in and ends
 * when the finger lifts, wherever it has wandered. What it writes is settled by
 * the first hour (see `strokeInk`), and each hour is written once per stroke.
 *
 * With no brush none of this starts, and a drag is an ordinary scroll.
 */
export function useHourPainting({ brush, activityAt, onPaint, onStroke }: HourPaintingOptions) {
  const strokeRef = useRef<Stroke | null>(null);
  // The browser follows a pointer press with a click; this tells that one from a
  // click made by a key or by assistive tech, which has no press before it.
  const pressedRef = useRef(false);

  const cover = (stroke: Stroke, day: Date, hour: number) => {
    for (const next of hoursBetween(stroke.last, hour)) {
      if (stroke.painted.has(next)) continue;
      stroke.painted.add(next);
      onPaint(day, next, stroke.ink);
    }
    stroke.last = hour;
  };

  /** The stroke this event belongs to, if it is still going. */
  const strokeOf = (event: PointerEvent<HTMLElement>) => {
    const stroke = strokeRef.current;
    return stroke && stroke.pointerId === event.pointerId && stroke.area === event.currentTarget ? stroke : null;
  };

  const endStroke = (event: PointerEvent<HTMLElement>) => {
    if (strokeOf(event)) strokeRef.current = null;
  };

  return function bind(day: Date, { perRow, holdTouch = false, from = 0, count = 24 }: HourAreaOptions) {
    const hourUnder = (event: PointerEvent<HTMLElement>) =>
      from + hourAtPoint({ x: event.clientX, y: event.clientY }, event.currentTarget.getBoundingClientRect(), perRow, count);

    return {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        pressedRef.current = false;
        // A second finger is not a second stroke.
        if (event.button !== 0 || event.isPrimary === false) return;
        const hour = hourUnder(event);
        const ink = strokeInk(brush, activityAt(day, hour));
        if (ink === undefined) return;
        onStroke?.();

        event.currentTarget.setPointerCapture?.(event.pointerId);
        const held = holdTouch && event.pointerType === "touch" ? hour : null;
        const stroke: Stroke = { pointerId: event.pointerId, area: event.currentTarget, ink, last: null, held, painted: new Set() };
        strokeRef.current = stroke;
        pressedRef.current = true;
        if (held === null) cover(stroke, day, hour);
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        const stroke = strokeOf(event);
        if (!stroke) return;
        // Nothing is pressed, so the lift happened where this could not see it.
        if (event.buttons === 0) return endStroke(event);
        const hour = hourUnder(event);
        if (stroke.held !== null) {
          if (hour === stroke.held) return;
          cover(stroke, day, stroke.held);
          stroke.held = null;
        }
        if (hour !== stroke.last) cover(stroke, day, hour);
      },
      onPointerUp: (event: PointerEvent<HTMLElement>) => {
        const stroke = strokeOf(event);
        if (!stroke) return;
        if (stroke.held !== null) cover(stroke, day, stroke.held);
        strokeRef.current = null;
      },
      // The browser took the gesture for a scroll: whatever was held never happened.
      onPointerCancel: endStroke,
      // Also follows every lift, by which time the stroke is over.
      onLostPointerCapture: endStroke,
      onClick: (event: MouseEvent<HTMLElement>) => {
        const followsPress = pressedRef.current && event.detail > 0;
        pressedRef.current = false;
        if (followsPress) return;
        const cell = (event.target as HTMLElement).closest<HTMLElement>("[data-hour]");
        if (!cell) return;
        const hour = Number(cell.dataset.hour);
        const ink = strokeInk(brush, activityAt(day, hour));
        if (ink === undefined) return;
        onStroke?.();
        onPaint(day, hour, ink);
      },
    };
  };
}
