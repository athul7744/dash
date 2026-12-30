"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

const HEADINGS = ".note-sheet .note-block-content > :is(h1, h2, h3, h4, h5)";
/** Its height, which the editor keeps clear of the caret (`scrollMargin`). */
export const SECTION_BAR_PX = 40;

/**
 * The heading of the part being read, pinned over the text once it has scrolled away.
 * The next heading pushes it out. Pressing it goes back to that heading.
 *
 * One bar rather than sticky headings: most notes keep a heading and its text side by
 * side, where a sticky heading has nothing to stick within, and nested ones would pile
 * up on each other.
 */
export function NoteSectionBar({ scrollRef }: { scrollRef: RefObject<HTMLElement | null> }) {
  const barRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLElement | null>(null);
  const [text, setText] = useState("");

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const bar = barRef.current;
      if (!bar) return;
      const top = scroller.getBoundingClientRect().top;
      let passed: HTMLElement | null = null;
      let next = Infinity;
      for (const heading of scroller.querySelectorAll<HTMLElement>(HEADINGS)) {
        const box = heading.getBoundingClientRect();
        // Folded away, or still empty.
        if (box.height === 0 || !heading.textContent?.trim()) continue;
        if (box.bottom <= top + 4) passed = heading;
        else {
          next = box.top - top;
          break;
        }
      }
      // Past the note itself, over its links and files, it would name the wrong thing.
      const end = scroller.querySelector(".note-sheet .ProseMirror")?.getBoundingClientRect();
      if (end) next = Math.min(next, end.bottom - top);

      const shown = passed && next > 0;
      headingRef.current = shown ? passed : null;
      bar.style.visibility = shown ? "visible" : "hidden";
      bar.style.transform = `translateY(${Math.min(0, next - SECTION_BAR_PX)}px)`;
      if (!shown) return;
      setText(passed!.textContent!.trim());
      // Over the text's own edge, wherever the outline beside it has put that.
      const sheet = scroller.querySelector(".note-sheet .ProseMirror")!.getBoundingClientRect();
      bar.style.paddingInline = `${Math.max(0, sheet.left - scroller.getBoundingClientRect().left)}px`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    schedule();
    scroller.addEventListener("scroll", schedule, { passive: true });
    // Folding, typing and late pictures move headings without a scroll.
    const observer = new ResizeObserver(schedule);
    for (const child of scroller.children) observer.observe(child);
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", schedule);
      observer.disconnect();
    };
  }, [scrollRef]);

  return (
    <div className="pointer-events-none sticky top-0 z-[15] h-0">
      {/* Cut off at the top edge, where the next heading pushes the bar out. It starts two
          pixels higher, or a row of the text shows over it where the edge falls between pixels. */}
      <div className="absolute inset-x-0 -top-0.5 overflow-hidden" style={{ height: SECTION_BAR_PX + 2 }}>
        <div ref={barRef} className="invisible h-full border-b border-border bg-background pt-0.5">
          <button
            type="button"
            tabIndex={-1}
            onClick={() => headingRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className="pointer-events-auto flex h-full w-full items-center text-left"
          >
            <span className="truncate font-heading text-[15px] font-bold">{text}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
