"use client";

import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";

import { useScrollAffordance } from "@/hooks/use-scroll-affordance";
import { cn } from "@/lib/shared/utils";

/**
 * The way down to an open note or folder, on one line with every name in full. It
 * scrolls sideways, and starts where the last name can be read from its beginning.
 */
export function PathLine({ label, steps, current, className }: { label: string; steps: ReactNode[]; current: string; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const currentRef = useRef<HTMLSpanElement>(null);
  useScrollAffordance(ref, steps.length);

  useEffect(() => {
    const line = ref.current;
    if (line && currentRef.current) line.scrollLeft = Math.min(currentRef.current.offsetLeft - 36, line.scrollWidth - line.clientWidth);
  }, [steps.length, current]);

  return (
    <nav
      ref={ref}
      aria-label={label}
      className={cn("pill-scroller relative flex min-w-0 items-center overflow-x-auto text-sm whitespace-nowrap text-muted-foreground [scrollbar-width:none] [touch-action:pan-x]", className)}
    >
      {/* The ends the fades watch for: a long name may never be in view whole. */}
      <span aria-hidden className="h-px w-px shrink-0" />
      {steps.map((step, index) => (
        <span key={index} className="flex shrink-0 items-center">
          {step}
          <ChevronRight aria-hidden className="mx-1.5 size-3.5 shrink-0 text-muted-foreground/60" />
        </span>
      ))}
      <span ref={currentRef} aria-current="page" className="shrink-0 font-semibold text-foreground">
        {current}
      </span>
      <span aria-hidden className="h-px w-px shrink-0" />
    </nav>
  );
}

export function PathStep({ className, ...props }: ComponentProps<"button">) {
  return <button type="button" className={cn("h-10 shrink-0 rounded-md outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", className)} {...props} />;
}
