"use client";

/**
 * Where the editor's own menus go. They open at the caret, inside whatever part
 * of the window is really free: under the note's top bar and, on a phone, above
 * the app bar, which itself rides on the on-screen keyboard.
 */

import { useLayoutEffect, useRef, useState, type ComponentProps, type RefObject } from "react";

import { cn } from "@/lib/shared/utils";

const MARGIN = 8;
const GAP = 6;

/** A line of text, or a grip. In window coordinates, unless a container is given: then in the container's. */
export type MenuAnchor = { left: number; top: number; bottom: number };
type Bounds = { left: number; right: number; top: number; bottom: number };

/** The shared look of a menu that floats over the text. */
const EDITOR_MENU = "rounded-[18px] border border-border bg-popover p-1.5 text-popover-foreground shadow-lg";
export const EDITOR_MENU_HEADING = "px-2 py-1.5 text-xs font-medium text-muted-foreground";
export const EDITOR_MENU_ITEM = "flex min-h-11 w-full items-center gap-2.5 rounded-xl px-2 text-left text-[15px] outline-none sm:min-h-8 sm:text-sm";

/** The part of the window no bar covers. */
export function menuBounds(): Bounds {
  let top = MARGIN;
  document.querySelectorAll("[data-notes-chrome-bar], [data-notes-phone-bar]").forEach((bar) => {
    const rect = bar.getBoundingClientRect();
    if (rect.height > 0) top = Math.max(top, rect.bottom + MARGIN);
  });
  const appBar = document.querySelector('[data-slot="app-bar"]')?.getBoundingClientRect();
  const bottom = (appBar && appBar.height > 0 ? appBar.top : window.innerHeight) - MARGIN;
  return { left: MARGIN, right: window.innerWidth - MARGIN, top, bottom };
}

/**
 * Fit a menu beside its anchor: on the preferred side if it has the room, on the
 * other if that one does, else on the roomier one with its height cut to fit.
 */
export function placeMenu(
  size: { width: number; height: number },
  anchor: MenuAnchor,
  bounds: Bounds,
  prefer: "above" | "below" = "below",
): { left: number; top: number; maxHeight: number } {
  const room = { below: bounds.bottom - anchor.bottom - GAP, above: anchor.top - GAP - bounds.top };
  const other = prefer === "below" ? "above" : "below";
  const side = size.height <= room[prefer] || (size.height > room[other] && room[prefer] >= room[other]) ? prefer : other;
  const maxHeight = Math.max(room[side], 0);
  const height = Math.min(size.height, maxHeight);
  return {
    left: Math.max(bounds.left, Math.min(anchor.left, bounds.right - size.width)),
    top: side === "below" ? anchor.bottom + GAP : anchor.top - GAP - height,
    maxHeight,
  };
}

/**
 * A menu at an anchor. With `containerRef` it sits inside that element and the
 * anchor is measured from it, so both scroll along with the text; without, it
 * stays put in the window.
 */
export function AnchoredMenu({
  anchor,
  containerRef,
  prefer,
  maxHeight = Infinity,
  innerRef,
  className,
  style,
  ...props
}: ComponentProps<"div"> & {
  anchor: MenuAnchor;
  containerRef?: RefObject<HTMLElement | null>;
  prefer?: "above" | "below";
  /** The tallest it may be, in pixels, however much room there is. */
  maxHeight?: number;
  innerRef?: RefObject<HTMLDivElement | null>;
}) {
  const ownRef = useRef<HTMLDivElement | null>(null);
  const ref = innerRef ?? ownRef;
  const [box, setBox] = useState<{ left: number; top: number; maxHeight: number } | null>(null);

  // Runs after every render: a menu being filtered changes height each time.
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const place = () => {
      // `scrollHeight` is the height it wants, whatever it has been cut to.
      const height = Math.max(element.scrollHeight + element.offsetHeight - element.clientHeight, element.offsetHeight);
      const origin = containerRef?.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
      const next = placeMenu(
        { width: element.offsetWidth, height: Math.min(height, maxHeight) },
        { left: anchor.left + origin.left, top: anchor.top + origin.top, bottom: anchor.bottom + origin.top },
        menuBounds(),
        prefer,
      );
      const placed = { left: next.left - origin.left, top: next.top - origin.top, maxHeight: Math.min(next.maxHeight, maxHeight) };
      setBox((current) =>
        current && current.left === placed.left && current.top === placed.top && current.maxHeight === placed.maxHeight ? current : placed,
      );
    };
    place();
  });

  return (
    <div
      ref={ref}
      className={cn(EDITOR_MENU, containerRef ? "absolute" : "fixed", "max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain", className)}
      style={{
        ...style,
        left: box?.left ?? 0,
        top: box?.top ?? 0,
        maxHeight: box && Number.isFinite(box.maxHeight) ? box.maxHeight : undefined,
        visibility: box ? undefined : "hidden",
      }}
      {...props}
    />
  );
}
