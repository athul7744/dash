/**
 * The font and text size of one note, kept in its page properties. A copy of Dash
 * that doesn't know them shows the note in the usual type. The CSS is in
 * globals.css, under "A note's own font and size".
 */

export const NOTE_FONTS = [
  { value: null, label: "Default", cssVar: "var(--font-serif), Georgia, serif" },
  { value: "inter", label: "Inter", cssVar: "var(--font-sans), system-ui, sans-serif" },
  { value: "hanken", label: "Hanken", cssVar: "var(--font-hanken), system-ui, sans-serif" },
  { value: "fraunces", label: "Fraunces", cssVar: "var(--font-fraunces), Georgia, serif" },
  { value: "bricolage", label: "Bricolage", cssVar: "var(--font-bricolage), system-ui, sans-serif" },
  { value: "mono", label: "Mono", cssVar: "var(--font-geist-mono), ui-monospace, monospace" },
] as const;

export const NOTE_SIZES = [
  { value: "small", label: "Small" },
  { value: null, label: "Default" },
  { value: "large", label: "Large" },
  { value: "larger", label: "Larger" },
] as const;

export type NoteText = {
  font: (typeof NOTE_FONTS)[number]["value"];
  textSize: (typeof NOTE_SIZES)[number]["value"];
};

/** What a page's properties ask for. Anything unknown counts as the default. */
export function readNoteText(properties: Record<string, unknown>): NoteText {
  return {
    font: NOTE_FONTS.find(({ value }) => value === properties.font)?.value ?? null,
    textSize: NOTE_SIZES.find(({ value }) => value === properties.textSize)?.value ?? null,
  };
}
