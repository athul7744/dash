"use client";

import { ViewTransition, type ReactNode } from "react";
import { usePathname } from "next/navigation";

/**
 * Fades one screen into the next. A screen inside an app comes in from the right and
 * leaves that way. Used from a `template.tsx`, which Next mounts anew for each screen.
 */
export function ScreenTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // Inside is one item of an app's list: /day/2026-01-05, /events/<id>. The tracker's views are not.
  const inside = pathname.split("/").filter(Boolean).length > 1 && !pathname.startsWith("/tracker/");
  const motion = inside ? "screen-inside" : "screen";
  return (
    <ViewTransition enter={motion} exit={motion} default="none">
      {children}
    </ViewTransition>
  );
}

/**
 * A part every screen draws for itself (the header, the app bar): it stays put while
 * the rest changes, and moves or resizes if the next screen's differs. One element per
 * name may be on the page at a time.
 */
export function SharedPart({ name, children }: { name: string; children: ReactNode }) {
  return (
    <ViewTransition name={name} share="shared-part" default="none">
      {children}
    </ViewTransition>
  );
}
