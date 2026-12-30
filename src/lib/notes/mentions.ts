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

/**
 * A piece of the title to look for in SQLite, which knows upper and lower case for plain
 * letters only and sees the text as JSON, with its quotes escaped.
 */
export function mentionProbe(title: string): string {
  const plain = title.match(/[a-z0-9]+/gi) ?? [];
  const longest = plain.reduce((best, word) => (word.length > best.length ? word : best), "");
  return longest.length >= 2 || !title.trim() ? longest : (title.trim().split(/["\\\s]+/).find(Boolean) ?? "");
}

/** Where the title stands in the text as whole words, in any case and with any spacing. */
function titleIn(text: string, title: string): { at: number; end: number } | null {
  const name = title.trim().split(/\s+/).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
  const match = new RegExp(`(?<![\\p{L}\\p{N}_])${name}(?![\\p{L}\\p{N}_])`, "iu").exec(text);
  return match && { at: match.index, end: match.index + match[0].length };
}

/** Text that is already something else: a web link, or code. */
const isTaken = (node: JSONContent) => (node.marks ?? []).some((mark) => mark.type === "link" || mark.type === "code");

/** The first plain mention under `nodes`, swapped by `swap`. Null when there is none. */
function swapFirst(nodes: JSONContent[], title: string, swap: (node: JSONContent, at: number, end: number) => JSONContent[]): JSONContent[] | null {
  for (const [i, node] of nodes.entries()) {
    let swapped: JSONContent[] | null = null;
    if (typeof node.text === "string") {
      const found = isTaken(node) ? null : titleIn(node.text, title);
      if (found) swapped = swap(node, found.at, found.end);
    } else if (node.content && node.type !== "codeBlock") {
      const content = swapFirst(node.content, title, swap);
      if (content) swapped = [{ ...node, content }];
    }
    if (swapped) return [...nodes.slice(0, i), ...swapped, ...nodes.slice(i + 1)];
  }
  return null;
}

const linesOf = (content: string | null | undefined) => pourInk((normalizeNoteDocument(content) as JSONContent).content ?? []);

export function hasMention(content: string | null | undefined, title: string): boolean {
  return canBeMentioned(title) && swapFirst(linesOf(content), title, (node) => [node]) !== null;
}

/** The block's content with its first mention made a link, or null when it has none. */
export function linkMentionIn(content: string | null | undefined, page: { id: string; title: string }): string | null {
  const nodes = swapFirst(linesOf(content), page.title, (node, at, end) => {
    const text = node.text!;
    return [
      ...(at > 0 ? [{ ...node, text: text.slice(0, at) }] : []),
      { type: ENTITY_REF_NODE_TYPE, attrs: { kind: "note", id: page.id, label: page.title.trim() }, ...(node.marks ? { marks: node.marks } : {}) },
      ...(end < text.length ? [{ ...node, text: text.slice(end) }] : []),
    ];
  });
  return nodes && serializeNoteDocument({ type: "doc", content: stowInk(nodes) });
}
