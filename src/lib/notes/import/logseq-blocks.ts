/**
 * The last step from Logseq text to blocks: what markdown has no way to write.
 * Highlights, links that know their note, days and formulas become the same pieces
 * the editor itself would have made.
 */

import type { JSONContent } from "@tiptap/core";

import { ENTITY_REF_NODE_TYPE, parseRefSegments } from "@/lib/links/tokens";
import { DATE_TOKEN_NODE_TYPE, parseDateToken } from "@/lib/notes/date-tokens";
import { INK_MARKS } from "@/lib/notes/editor/ink";
import { markdownToBlockNodes } from "@/lib/notes/editor/markdown-paste";

import { MATH_BLOCK, MATH_INLINE } from "./logseq-normalize";

const HIGHLIGHT = /(\^\^|==)(?=\S)(.+?)(?<=\S)\1/g;
const HIGHLIGHT_MARK = { type: INK_MARKS.highlight, attrs: { color: "yellow" } };

const isCode = (node: JSONContent) => (node.marks ?? []).some((mark) => mark.type === "code");

export function logseqToBlockNodes(body: string): JSONContent[] {
  return markdownToBlockNodes(body).map(finishNode);
}

function finishNode(node: JSONContent): JSONContent {
  if (!node.content || node.type === "codeBlock") return node;
  const only = node.content.length === 1 ? node.content[0] : null;
  if (node.type === "paragraph" && only?.text?.startsWith(MATH_BLOCK)) {
    return { type: "mathBlock", attrs: { latex: only.text.slice(1) } };
  }
  if (!node.content.some((child) => child.type === "text")) return { ...node, content: node.content.map(finishNode) };
  return { ...node, content: highlight(node.content).flatMap(finishText) };
}

/** Takes the `^^` away and marks what was between, which bold or a link may have split. */
function highlight(nodes: JSONContent[]): JSONContent[] {
  // One character for anything that isn't plain text, so places in `line` are places in the nodes.
  const line = nodes.map((node) => (node.text === undefined ? "\n" : isCode(node) ? "\0".repeat(node.text.length) : node.text)).join("");
  const found = [...line.matchAll(HIGHLIGHT)].map((match) => ({ from: match.index, to: match.index + match[0].length }));
  if (found.length === 0) return nodes;

  let at = 0;
  return nodes.flatMap((node) => {
    const start = at;
    at += node.text?.length ?? 1;
    if (node.text === undefined) return [node];
    const cuts = [start, ...found.flatMap(({ from, to }) => [from, from + 2, to - 2, to]).filter((cut) => cut > start && cut < at), at];
    return cuts.slice(0, -1).flatMap((from, index) => {
      const to = cuts[index + 1];
      if (found.some((run) => (from >= run.from && to <= run.from + 2) || (from >= run.to - 2 && to <= run.to))) return [];
      const text = node.text!.slice(from - start, to - start);
      const inside = found.some((run) => from >= run.from && to <= run.to);
      return [inside ? { ...node, text, marks: [...(node.marks ?? []), HIGHLIGHT_MARK] } : { ...node, text }];
    });
  });
}

function finishText(node: JSONContent): JSONContent[] {
  if (node.text === undefined) return [node];
  if (isCode(node)) {
    const math = node.text.startsWith(MATH_INLINE) || node.text.startsWith(MATH_BLOCK);
    return math ? [{ type: "mathInline", attrs: { latex: node.text.slice(1) } }] : [node];
  }
  return parseRefSegments(node.text).flatMap((segment): JSONContent[] =>
    segment.type === "ref"
      ? [{ type: ENTITY_REF_NODE_TYPE, attrs: { label: segment.label, kind: segment.kind, id: segment.id } }]
      : segment.text.split(/(\{[A-Z][a-z]{2} \d{1,2}, \d{4}\})/).flatMap((text, index): JSONContent[] => {
          if (!text) return [];
          return index % 2 === 1 && parseDateToken(text.slice(1, -1))
            ? [{ type: DATE_TOKEN_NODE_TYPE, attrs: { date: text.slice(1, -1) } }]
            : [{ ...node, text }];
        }),
  );
}
