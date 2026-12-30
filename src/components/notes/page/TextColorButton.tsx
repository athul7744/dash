"use client";

import { useState } from "react";
import { Baseline, X } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { INK_COLORS, type InkColor, type InkKind } from "@/lib/notes/editor/ink";
import { cn } from "@/lib/shared/utils";

export type InkAtCaret = Record<InkKind, InkColor | null>;

const ROWS: { kind: InkKind; label: string }[] = [
  { kind: "text", label: "Text" },
  { kind: "highlight", label: "Highlight" },
];

const SWATCH = "grid size-11 place-items-center rounded-xl outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:size-9";

/** Pressing any of it must not take the focus: that would drop the selection it is about to colour. */
export const keepFocus = {
  onPointerDown: (event: React.PointerEvent) => event.preventDefault(),
  onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
};

/** Colours the selected words, or what is typed next, and what is behind them. */
export function TextColorButton({
  disabled,
  side,
  className,
  iconClassName,
  getInk,
  onInk,
}: {
  disabled: boolean;
  side: "top" | "bottom";
  className: string;
  iconClassName: string;
  getInk: () => InkAtCaret;
  onInk: (kind: InkKind, color: InkColor | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [ink, setInk] = useState<InkAtCaret>({ text: null, highlight: null });

  const pick = (kind: InkKind, color: InkColor | null) => {
    setOpen(false);
    onInk(kind, color);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setInk(getInk());
        setOpen(next);
      }}
    >
      <PopoverTrigger disabled={disabled} aria-label="Text color" title="Text color" className={className} {...keepFocus}>
        <Baseline className={iconClassName} aria-hidden />
      </PopoverTrigger>
      <PopoverContent side={side} sideOffset={12} initialFocus={false} finalFocus={false} className="w-auto gap-1.5" {...keepFocus}>
        {ROWS.map(({ kind, label }) => (
          <div key={kind} role="group" aria-label={label}>
            <p aria-hidden className="px-2 pb-0.5 text-xs font-medium text-muted-foreground">
              {label}
            </p>
            <div className="grid grid-cols-5">
              {INK_COLORS.map((color) => (
                <button key={color} type="button" aria-label={`${label} ${color}`} title={color} aria-pressed={ink[kind] === color} onClick={() => pick(kind, color)} className={cn(SWATCH, "capitalize", ink[kind] === color && "bg-accent")}>
                  <span {...{ [kind === "text" ? "data-ink" : "data-highlight"]: color }} className="grid size-7 place-items-center rounded-lg font-heading text-lg leading-none font-bold">
                    A
                  </span>
                </button>
              ))}
              <button type="button" aria-label={`No ${label.toLowerCase()} color`} title="None" onClick={() => pick(kind, null)} className={cn(SWATCH, "text-muted-foreground")}>
                <X className="size-[18px]" aria-hidden />
              </button>
            </div>
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}
