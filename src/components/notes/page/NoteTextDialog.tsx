"use client";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { NOTE_FONTS, NOTE_SIZES, type NoteText } from "@/lib/notes/note-text";
import { cn } from "@/lib/shared/utils";

const CHOICE = "rounded-2xl border-2 bg-card outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring";

/** The font and text size of one note. The note stays in view behind it and changes at once. */
export function NoteTextDialog({ text, onChange, open, onOpenChange }: { text: NoteText; onChange: (change: Partial<NoteText>) => void; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent overlayClassName="bg-transparent dark:bg-transparent" className="shadow-2xl sm:top-16 sm:right-6 sm:left-auto sm:translate-x-0 sm:translate-y-0">
        <DialogTitle>Font and size</DialogTitle>
        <div role="group" aria-label="Font" className="grid grid-cols-3 gap-2">
          {NOTE_FONTS.map(({ value, label, cssVar }) => (
            <button
              key={label}
              type="button"
              aria-pressed={text.font === value}
              aria-label={label}
              onClick={() => onChange({ font: value })}
              className={cn(CHOICE, "px-2 py-2.5 text-center", text.font === value ? "border-app" : "border-border hover:border-foreground/25")}
            >
              <span className="block text-2xl leading-tight font-semibold" style={{ fontFamily: cssVar }}>
                Ag
              </span>
              <span className="block truncate text-[13px] text-muted-foreground">{label}</span>
            </button>
          ))}
        </div>
        <div role="group" aria-label="Text size" className="grid grid-cols-4 gap-2">
          {NOTE_SIZES.map(({ value, label }, step) => (
            <button
              key={label}
              type="button"
              aria-pressed={text.textSize === value}
              aria-label={label}
              title={label}
              onClick={() => onChange({ textSize: value })}
              className={cn(CHOICE, "grid h-13 place-items-center font-serif leading-none font-semibold", text.textSize === value ? "border-app" : "border-border hover:border-foreground/25")}
            >
              <span style={{ fontSize: 15 + step * 4 }}>A</span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
