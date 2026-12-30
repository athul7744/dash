"use client";

import { Redo2, Undo2 } from "lucide-react";

import { move } from "@/lib/shared/flourish";
import { cn } from "@/lib/shared/utils";

/**
 * Takes back the last change to the hours or moods, or does it again. `floating` is
 * the phone's, a round button beside the week's pill that is only there when it has
 * something to do; its place is kept, so the pill never moves.
 */
export function UndoButton({ redo = false, enabled, floating = false, onClick }: { redo?: boolean; enabled: boolean; floating?: boolean; onClick: () => void }) {
  const Icon = redo ? Redo2 : Undo2;
  const label = redo ? "Redo" : "Undo";
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={!enabled}
      onClick={(event) => {
        move(event.currentTarget.firstElementChild, redo ? "on" : "back");
        onClick();
      }}
      className={cn(
        "grid shrink-0 place-items-center rounded-full outline-none transition-[background-color,opacity,scale,visibility] hover:bg-accent active:scale-85 focus-visible:ring-2 focus-visible:ring-ring",
        floating
          ? "size-12 border border-border bg-popover shadow-lg disabled:invisible disabled:scale-75 disabled:opacity-0"
          : "size-11 text-foreground/85 disabled:pointer-events-none disabled:opacity-35 sm:size-10",
      )}
    >
      <Icon className="size-5" aria-hidden />
    </button>
  );
}
