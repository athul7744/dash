"use client";

import { useState } from "react";
import { Baseline, CaseSensitive, X } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { INK_COLORS, type InkColor, type InkKind } from "@/lib/notes/editor/ink";
import type { TextLook } from "@/lib/notes/editor/note-tools";
import { cn } from "@/lib/shared/utils";

import { TextFormatRows, type TextFormat } from "./TextFormatRows";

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

/**
 * Colours the selected words, or what is typed next, and what is behind them. With
 * `format` it is the one button for how text looks: bold, headings and the rest come first.
 */
export function TextColorButton({
  disabled,
  side,
  className,
  iconClassName,
  getInk,
  onInk,
  format,
}: {
  disabled: boolean;
  side: "top" | "bottom";
  className: string;
  iconClassName: string;
  getInk: () => InkAtCaret;
  onInk: (kind: InkKind, color: InkColor | null) => void;
  format?: TextFormat;
}) {
  const [open, setOpen] = useState(false);
  const [ink, setInk] = useState<InkAtCaret>({ text: null, highlight: null });
  const [look, setLook] = useState<TextLook>({ marks: [], level: undefined });
  const label = format ? "Format text" : "Text color";
  const Icon = format ? CaseSensitive : Baseline;

  /** Stays open, since one look is often followed by another, and shows which are on now. */
  const then = (act: () => void) => {
    act();
    if (format) setLook(format.getLook());
  };

  const pick = (kind: InkKind, color: InkColor | null) => {
    setOpen(false);
    onInk(kind, color);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setInk(getInk());
          if (format) {
            setLook(format.getLook());
            // Android draws the handles of a selection over this menu, where they take its taps. They go
            // once the selection has changed from code, so it is a caret for a moment, then itself again.
            const words = window.getSelection();
            if (words && !words.isCollapsed) {
              const { anchorNode, anchorOffset, focusNode, focusOffset } = words;
              words.collapse(focusNode, focusOffset);
              setTimeout(() => {
                if (anchorNode?.isConnected && focusNode?.isConnected) words.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
              }, 60);
            }
          }
        }
        setOpen(next);
      }}
    >
      <PopoverTrigger disabled={disabled} aria-label={label} title={label} className={className} {...keepFocus}>
        <Icon className={iconClassName} aria-hidden />
      </PopoverTrigger>
      <PopoverContent side={side} sideOffset={12} initialFocus={false} finalFocus={false} className="w-auto gap-1.5" {...keepFocus}>
        {format ? (
          <TextFormatRows
            look={look}
            onMark={(name) => then(() => format.onMark(name))}
            onStyle={(level) => then(() => format.onStyle(level))}
            onClear={() => then(format.onClear)}
            className={cn(SWATCH, "text-foreground aria-pressed:bg-app-tint aria-pressed:text-app [&_svg]:size-5")}
          />
        ) : null}
        {ROWS.map(({ kind, label }) => (
          <div key={kind} role="group" aria-label={label}>
            <p aria-hidden className="px-2 pb-0.5 text-xs font-medium text-muted-foreground">
              {format && kind === "text" ? "Color" : label}
            </p>
            {/* Under the format rows each set is one line to scroll, half a color showing at its end: taller, it would cover the words. */}
            <div className={format ? "flex w-[min(330px,calc(100vw-2.5rem))] overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&>button]:shrink-0" : "grid grid-cols-7"}>
              {INK_COLORS.map((color) => (
                <button key={color} type="button" aria-label={`${label} ${color}`} title={color} aria-pressed={ink[kind] === color} onClick={() => pick(kind, color)} className={cn(SWATCH, "capitalize", ink[kind] === color && "bg-accent")}>
                  <span {...{ [kind === "text" ? "data-ink" : "data-highlight"]: color }} className="grid size-7 place-items-center rounded-lg font-heading text-lg leading-none font-bold">
                    A
                  </span>
                </button>
              ))}
              <button type="button" aria-label={`No ${label.toLowerCase()} color`} title="None" onClick={() => pick(kind, null)} className={cn(SWATCH, "text-muted-foreground", format && "order-first")}>
                <X className="size-[18px]" aria-hidden />
              </button>
            </div>
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}
