"use client";

import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

import { useSwipe } from "@/hooks/use-swipe";

/**
 * The week's brushes over its hours. On a phone the brushes stay at the top while
 * the hours scroll, with the days' names under them (`TimeGrid` reads
 * `--week-sticky-top` for that), and a sideways swipe changes the week. It ends
 * with the hours, so neither covers what comes below.
 */
export function WeekGridFrame({ toolbar, onStep, children }: { toolbar: ReactNode; onStep: (weeks: 1 | -1) => void; children: ReactNode }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLElement>(null);
  const swipe = useSwipe(onStep);

  // The brushes take one row or two, depending on how many there are.
  useEffect(() => {
    const bar = toolbarRef.current;
    if (!bar || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => frameRef.current?.style.setProperty("--week-sticky-top", `${Math.floor(bar.offsetHeight)}px`));
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={frameRef}>
      {/* Off the right edge on a phone, where the pills scroll away under it. */}
      <section ref={toolbarRef} className="mb-[18px] max-sm:sticky max-sm:top-0 max-sm:z-20 max-sm:-mx-3 max-sm:-mt-2 max-sm:mb-0 max-sm:bg-background max-sm:pt-2 max-sm:pb-3 max-sm:pl-3">
        {toolbar}
      </section>
      <div {...swipe} className="[touch-action:pan-y]">{children}</div>
    </div>
  );
}
