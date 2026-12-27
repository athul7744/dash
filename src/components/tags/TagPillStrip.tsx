"use client";

import { useEffect, useRef, useState } from "react";

import { TagPill, useLinkedPills } from "@/components/tags/TagPill";
import { cn } from "@/lib/shared/utils";
import { getTagDotClass } from "@/lib/tasks/colors";

type TagPillItem = {
  id: string;
  name: string;
  color: string;
};

/**
 * An item's tags on one line that scrolls sideways when they don't fit. Each pill
 * opens its tag's page.
 *
 * `collapsible` folds a strip that doesn't fit into bands of colour, which expand
 * on a press and fold again after `autoCollapseMs`.
 */
export function TagPillStrip({
  tags,
  className,
  collapsible = false,
  autoCollapseMs = 10000,
  expandOnClick = false,
  useParentScroll = false,
  linked = true,
}: {
  tags: TagPillItem[];
  className?: string;
  collapsible?: boolean;
  autoCollapseMs?: number;
  expandOnClick?: boolean;
  useParentScroll?: boolean;
  /** Whether the pills are links. They never are inside a button. */
  linked?: boolean;
}) {
  const asLinks = useLinkedPills(linked);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLDivElement | null>(null);
  const collapseTimeoutRef = useRef<number | null>(null);
  const [hasOverflow, setHasOverflow] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const hasTags = tags.length > 0;

  useEffect(() => {
    // Only collapsible strips measure/collapse; when off, `hasOverflow` and
    // `isExpanded` stay inert (the render guards on `collapsible`), so there is
    // nothing to reset here.
    if (!collapsible) return;

    const updateOverflow = () => {
      const container = containerRef.current;
      const measure = measureRef.current;
      if (!container || !measure) {
        return;
      }

      const nextHasOverflow = measure.scrollWidth > container.clientWidth;
      setHasOverflow(nextHasOverflow);

      if (!nextHasOverflow) {
        setIsExpanded(false);
      }
    };

    updateOverflow();

    const resizeObserver = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => updateOverflow());

    if (resizeObserver) {
      if (containerRef.current) {
        resizeObserver.observe(containerRef.current);
      }
      if (measureRef.current) {
        resizeObserver.observe(measureRef.current);
      }
    }

    window.addEventListener("resize", updateOverflow);

    return () => {
      window.removeEventListener("resize", updateOverflow);
      resizeObserver?.disconnect();
    };
  }, [collapsible, tags]);

  useEffect(() => {
    if (!collapsible || !hasOverflow || !isExpanded) {
      if (collapseTimeoutRef.current !== null) {
        window.clearTimeout(collapseTimeoutRef.current);
        collapseTimeoutRef.current = null;
      }
      return;
    }

    collapseTimeoutRef.current = window.setTimeout(() => {
      setIsExpanded(false);
      collapseTimeoutRef.current = null;
    }, autoCollapseMs);

    return () => {
      if (collapseTimeoutRef.current !== null) {
        window.clearTimeout(collapseTimeoutRef.current);
        collapseTimeoutRef.current = null;
      }
    };
  }, [autoCollapseMs, collapsible, hasOverflow, isExpanded]);

  if (!hasTags) {
    return null;
  }

  const shouldShowBands = collapsible && hasOverflow && !isExpanded;
  const bands = tags.map((tag) => (
    <span key={tag.id} className={cn("h-5 w-2.5 shrink-0 rounded-[4px]", getTagDotClass(tag.color || "slate"))} />
  ));
  const pills = tags.map((tag) => <TagPill key={tag.id} tag={tag} linked={asLinks} />);

  return (
    <>
      <div className="pointer-events-none absolute opacity-0" aria-hidden="true">
        <div ref={measureRef} className="flex min-w-max items-center gap-1.5 pr-1">
          {tags.map((tag) => <TagPill key={tag.id} tag={tag} />)}
        </div>
      </div>

      <div ref={containerRef} className={cn(useParentScroll ? "w-max" : "min-w-0", className)}>
        {shouldShowBands ? (
          // Inside a button the press is the button's, so only a strip standing on
          // its own can be a button too.
          expandOnClick && asLinks ? (
            <button
              type="button"
              aria-label="Expand tags"
              onClick={(event) => {
                event.stopPropagation();
                setIsExpanded(true);
              }}
              className="pointer-events-auto flex h-5 items-center gap-0.5 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {bands}
            </button>
          ) : (
            <div
              onPointerDown={expandOnClick ? (event) => {
                event.preventDefault();
                event.stopPropagation();
              } : undefined}
              onClick={expandOnClick ? (event) => {
                event.preventDefault();
                event.stopPropagation();
                setIsExpanded(true);
              } : undefined}
              className={cn("flex h-5 items-center gap-0.5 rounded-sm", expandOnClick ? "cursor-pointer" : null)}
              aria-label="Expand tags"
            >
              {bands}
            </div>
          )
        ) : useParentScroll ? (
          <div className="flex min-w-max items-center gap-1.5 pr-1">{pills}</div>
        ) : (
          // The padding is room for each link's taller press area, which a
          // scroller would otherwise cut off.
          <div className="-my-2.5 overflow-x-auto overscroll-y-none py-2.5 [scrollbar-width:none] [touch-action:pan-x_pan-y] [&::-webkit-scrollbar]:hidden">
            <div className="flex min-w-max items-center gap-1.5 pr-1">{pills}</div>
          </div>
        )}
      </div>
    </>
  );
}
