/**
 * Coloured text and highlights, between the editor and the `blocks` rows.
 *
 * In the editor they are marks. A copy of Dash that doesn't know a mark can't read the
 * block that holds it and shows the note empty, and an older copy may share these
 * rows. So a row keeps the words plain and lists the colours beside them, in an `ink`
 * attribute on the line, which such a copy passes over.
 */

import type { JSONContent } from "@tiptap/core";

import type { ItemColor } from "@/lib/shared/item-colors";

/** The colours in a note, for words, highlights and whole blocks: the item colours that can be told apart as text. */
export const INK_COLORS = ["gray", "brown", "red", "orange", "yellow", "lime", "green", "teal", "cyan", "blue", "indigo", "purple", "pink"] as const satisfies readonly ItemColor[];
export type InkColor = (typeof INK_COLORS)[number];
export const inkName = (color: InkColor) => color[0].toUpperCase() + color.slice(1);
export type InkKind = "text" | "highlight";

export const INK_MARKS: Record<InkKind, string> = { text: "textColor", highlight: "textHighlight" };
const KINDS = Object.keys(INK_MARKS) as InkKind[];

export const isInkColor = (value: unknown): value is InkColor => INK_COLORS.includes(value as InkColor);

/** From, to, which kind, and the colour. Text counts its length, anything else in a line counts one. */
type Run = [number, number, InkKind, InkColor];

const sizeOf = (node: JSONContent) => (typeof node.text === "string" ? node.text.length : 1);

/** Moves the marks into `ink`, for a row. */
export function stowInk(nodes: JSONContent[]): JSONContent[] {
  return nodes.map((node) => {
    if (!node.content) return node;
    const runs: Run[] = [];
    let at = 0;
    const content = stowInk(node.content).map((child) => {
      const end = at + sizeOf(child);
      const inks = (child.marks ?? []).flatMap((mark) => {
        const kind = KINDS.find((k) => INK_MARKS[k] === mark.type);
        return kind ? [{ kind, color: mark.attrs?.color as unknown }] : [];
      });
      for (const { kind, color } of inks) {
        if (!isInkColor(color)) continue;
        // Bold in the middle of a coloured word splits the text, not the colour.
        const before = runs.findLast((run) => run[2] === kind);
        if (before && before[1] === at && before[3] === color) before[1] = end;
        else runs.push([at, end, kind, color]);
      }
      at = end;
      if (inks.length === 0) return child;
      const { marks, ...rest } = child;
      const others = marks!.filter((mark) => !KINDS.some((kind) => INK_MARKS[kind] === mark.type));
      return others.length > 0 ? { ...rest, marks: others } : rest;
    });
    return { ...node, ...(runs.length > 0 ? { attrs: { ...node.attrs, ink: runs } } : {}), content: joinText(content) };
  });
}

/** Text the colours had split is one piece again, as it would be without them. */
function joinText(content: JSONContent[]): JSONContent[] {
  const out: JSONContent[] = [];
  for (const node of content) {
    const last = out.at(-1);
    if (last?.text !== undefined && node.text !== undefined && JSON.stringify(last.marks ?? []) === JSON.stringify(node.marks ?? [])) {
      out[out.length - 1] = { ...last, text: last.text + node.text };
    } else out.push(node);
  }
  return out;
}

/** Puts the marks back, for the editor. */
export function pourInk(nodes: JSONContent[]): JSONContent[] {
  return nodes.map((node) => {
    if (!node.content) return node;
    const content = pourInk(node.content);
    if (!node.attrs || !("ink" in node.attrs)) return { ...node, content };

    const { ink, ...attrs } = node.attrs;
    const runs = Array.isArray(ink)
      ? ink.filter((run): run is Run => Array.isArray(run) && Number.isInteger(run[0]) && Number.isInteger(run[1]) && KINDS.includes(run[2]) && isInkColor(run[3]))
      : [];
    let at = 0;
    const inked = content.flatMap((child) => {
      const from = at, to = at + sizeOf(child);
      at = to;
      const cuts = child.text === undefined ? [from, to] : [...new Set([from, to, ...runs.flatMap(([a, b]) => [a, b]).filter((cut) => cut > from && cut < to)])].sort((a, b) => a - b);
      return cuts.slice(0, -1).map((start, i): JSONContent => {
        const end = cuts[i + 1];
        const marks = runs.filter(([a, b]) => a <= start && b >= end).map(([, , kind, color]) => ({ type: INK_MARKS[kind], attrs: { color } }));
        return {
          ...child,
          ...(child.text === undefined ? {} : { text: child.text.slice(start - from, end - from) }),
          ...(marks.length > 0 ? { marks: [...(child.marks ?? []), ...marks] } : {}),
        };
      });
    });
    return { ...node, attrs, content: inked };
  });
}
