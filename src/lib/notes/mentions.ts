/**
 * Where another note writes this note's title without linking it, and turning that into
 * the link. Pure: both work on a block's stored content.
 */

import type { JSONContent } from "@tiptap/core";

import { ENTITY_REF_NODE_TYPE } from "@/lib/links/tokens";
import { pourInk, stowInk } from "@/lib/notes/editor/ink";
import { normalizeNoteDocument, serializeNoteDocument } from "@/lib/notes/notes-content";

/** Shorter titles stand in too many ordinary sentences. */
const SHORTEST_TITLE = 3;

export function canBeMentioned(title: string): boolean {
  const name = title.trim();
  return name.length >= SHORTEST_TITLE && !/^untitled( note)?( \(\d+\))?$/i.test(name);
}

/** The title's pieces that read the same to SQLite as to us, longest first: it knows upper and lower case for plain letters only. */
const plainPieces = (title: string) => (title.match(/[a-z0-9]{2,}/gi) ?? []).sort((a, b) => b.length - a.length);

/**
 * The pieces of the title a block must all have, to look for in SQLite. It sees the
 * text as JSON, with its quotes escaped.
 */
export function mentionProbes(title: string): string[] {
  const plain = plainPieces(title);
  return plain.length > 0 ? plain : title.trim().split(/["\\\s]+/).filter(Boolean).slice(0, 1);
}

/**
 * What to ask the search index for the notes that have the title's words in a row. Null
 * for a title without a plain word: the index may split or drop other signs and letters.
 */
export function mentionMatch(title: string): string | null {
  return plainPieces(title).length > 0 ? `body : "${title.replace(/"/g, " ")}"` : null;
}

/** Finds the title in a text as whole words, in any case and with any spacing. */
function titlePattern(title: string): RegExp {
  const name = title.trim().split(/\s+/).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
  return new RegExp(`(?<![\\p{L}\\p{N}_])${name}(?![\\p{L}\\p{N}_])`, "iu");
}

/** The first plain mention under `nodes`, swapped by `swap`. Null when there is none. */
function swapFirst(nodes: JSONContent[], pattern: RegExp, swap: (node: JSONContent, at: number, end: number) => JSONContent[]): JSONContent[] | null {
  for (const [i, node] of nodes.entries()) {
    let swapped: JSONContent[] | null = null;
    if (typeof node.text === "string") {
      // A web link or code is already something else.
      const found = node.marks?.some((mark) => mark.type === "link" || mark.type === "code") ? null : pattern.exec(node.text);
      if (found) swapped = swap(node, found.index, found.index + found[0].length);
    } else if (node.content && node.type !== "codeBlock") {
      const content = swapFirst(node.content, pattern, swap);
      if (content) swapped = [{ ...node, content }];
    }
    if (swapped) return [...nodes.slice(0, i), ...swapped, ...nodes.slice(i + 1)];
  }
  return null;
}

const linesOf = (content: string | null | undefined) => pourInk((normalizeNoteDocument(content) as JSONContent).content ?? []);

export function hasMention(content: string | null | undefined, title: string): boolean {
  return canBeMentioned(title) && swapFirst(linesOf(content), titlePattern(title), (node) => [node]) !== null;
}

/** The block's content with its first mention made a link, or null when it has none. */
export function linkMentionIn(content: string | null | undefined, page: { id: string; title: string }): string | null {
  const nodes = swapFirst(linesOf(content), titlePattern(page.title), (node, at, end) => {
    const text = node.text!;
    return [
      ...(at > 0 ? [{ ...node, text: text.slice(0, at) }] : []),
      { type: ENTITY_REF_NODE_TYPE, attrs: { kind: "note", id: page.id, label: page.title.trim() }, ...(node.marks ? { marks: node.marks } : {}) },
      ...(end < text.length ? [{ ...node, text: text.slice(end) }] : []),
    ];
  });
  return nodes && serializeNoteDocument({ type: "doc", content: stowInk(nodes) });
}
