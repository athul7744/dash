"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

import { DURATION, EASE } from "@/lib/shared/motion";
import { cn } from "@/lib/shared/utils";

/** A button in the panel's head. */
export const PANEL_BUTTON =
  "grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-sm:size-11";

/**
 * A part of a card that opens to edit one thing, such as its link or reminders.
 * The button that opens it also closes it, and carries `aria-expanded` and
 * `aria-controls={id}`; so do the ✕ and Escape. What is
 * typed is saved as it is typed, so closing never drops anything.
 */
export function CardPanel({
  id,
  title,
  open,
  onClose,
  actions,
  className,
  children,
}: {
  id: string;
  title: string;
  open: boolean;
  onClose: () => void;
  /** Buttons beside the ✕. */
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const reduce = useReducedMotion();
  // Just opened, the focus is still on the button that did it, outside the panel.
  useEffect(() => {
    if (!open) return;
    const button = document.querySelector<HTMLElement>(`[aria-controls="${id}"]`);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    button?.addEventListener("keydown", onKeyDown);
    return () => button?.removeEventListener("keydown", onKeyDown);
  }, [id, open, onClose]);
  const close = () => {
    document.querySelector<HTMLElement>(`[aria-controls="${id}"]`)?.focus({ preventScroll: true });
    onClose();
  };
  return (
    <AnimatePresence initial={false}>
      {open ? (
        <motion.div
          id={id}
          role="group"
          aria-label={title}
          data-no-swipe
          initial={reduce ? false : { height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={reduce ? undefined : { height: 0, opacity: 0 }}
          transition={{ duration: DURATION.base, ease: EASE.standard }}
          // One opened low on the screen comes out from behind the app bar and the add button.
          onAnimationComplete={(now) => {
            if (typeof now === "object" && "height" in now && now.height === "auto") document.getElementById(id)?.scrollIntoView?.({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
          }}
          className="scroll-mt-4 scroll-mb-[var(--mobile-bottom-fab-clearance)] overflow-clip sm:scroll-mb-4"
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            close();
          }}
        >
          <div className={cn("border-t border-border px-4 pt-1 pb-3", className)}>
            <div className="-mr-2.5 flex items-center">
              <h4 className="mr-auto text-sm font-semibold">{title}</h4>
              {actions}
              <button type="button" onClick={close} aria-label={`Close ${title.toLowerCase()}`} title="Close" className={PANEL_BUTTON}>
                <X className="size-4" aria-hidden />
              </button>
            </div>
            {children}
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
