"use client";

import { Bold, Code, Italic, RemoveFormatting, Strikethrough } from "lucide-react";

import { TEXT_STYLE_ICONS } from "@/components/notes/BlockContextMenu";
import { TEXT_STYLES } from "@/components/notes/block-context-menu-options";
import type { TextLook } from "@/lib/notes/editor/note-tools";

export const TEXT_MARKS = [
  { name: "bold", label: "Bold", keys: "Ctrl+B", Icon: Bold },
  { name: "italic", label: "Italic", keys: "Ctrl+I", Icon: Italic },
  { name: "strike", label: "Strikethrough", keys: "Ctrl+Shift+S", Icon: Strikethrough },
  { name: "code", label: "Code", keys: "Ctrl+E", Icon: Code },
] as const;

/** What the rows do to the note, and read from it. */
export type TextFormat = {
  getLook: () => TextLook;
  onMark: (name: string) => void;
  /** A heading's level, or null for plain text. */
  onStyle: (level: number | null) => void;
  onClear: () => void;
};

/** How words look and what kind their line is, in the phone's format menu. */
export function TextFormatRows({ look, className, onMark, onStyle, onClear }: Omit<TextFormat, "getLook"> & { look: TextLook; /** Of each button. */ className: string }) {
  return (
    <>
      <div role="group" aria-label="Words" className="flex">
        {TEXT_MARKS.map(({ name, label, Icon }) => (
          <button key={name} type="button" aria-label={label} aria-pressed={look.marks.includes(name)} onClick={() => onMark(name)} className={className}>
            <Icon aria-hidden />
          </button>
        ))}
        <button type="button" aria-label="Clear formatting" onClick={onClear} className={className}>
          <RemoveFormatting aria-hidden />
        </button>
      </div>
      <div role="group" aria-label="Line" className="flex">
        {TEXT_STYLES.map(({ id, label }) => {
          const Icon = TEXT_STYLE_ICONS[id];
          const level = id === "paragraph" ? null : Number(id.slice(-1));
          return (
            <button key={id} type="button" aria-label={label} aria-pressed={look.level === level} onClick={() => onStyle(level)} className={className}>
              <Icon aria-hidden />
            </button>
          );
        })}
      </div>
    </>
  );
}
