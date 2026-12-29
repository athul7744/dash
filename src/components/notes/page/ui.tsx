"use client";

import type { MouseEvent } from "react";
import { FileText } from "lucide-react";

import { cn } from "@/lib/shared/utils";
import { SpriteIcon } from "@/components/notes/SpriteIcon";

/** The quiet buttons that offer what a note doesn't have yet. */
export const HEAD_CHIP =
  "not-in-picture relative inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 max-sm:after:absolute max-sm:after:inset-x-0 max-sm:after:-inset-y-1";

/**
 * Click handler for a page `<Link>`. A plain left-click opens in-app via
 * `onSelectPage` (a `startTransition` navigation that keeps the persistent
 * shell and shows only the editor's own skeleton — no full-page route
 * skeleton). Modifier / middle clicks fall through to the `href` so
 * open-in-new-tab still works.
 */
export function selectPageOnClick(onSelectPage: (id: string) => void, id: string) {
  return (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    onSelectPage(id);
  };
}

export function PageIcon({ emoji, className, fallbackClassName, size = 16 }: { emoji?: string | null; className?: string; fallbackClassName?: string; size?: number }) {
  if (emoji) {
    return <SpriteIcon name={emoji} size={size} className={cn("shrink-0", className)} />;
  }

  return <FileText className={cn(className, fallbackClassName)} aria-hidden="true" />;
}
