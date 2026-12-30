import { ENTITY_REF_NODE_TYPE } from "@/lib/links/tokens";
import { DATE_TOKEN_NODE_TYPE } from "@/lib/notes/date-tokens";
import { normalizeNoteDocument } from "@/lib/notes/notes-content";

type Node = { type?: string; text?: string; attrs?: Record<string, unknown>; content?: Node[] };

const WORDS_A_MINUTE = 220;

function wordsOf(node: Node): string {
  if (typeof node.text === "string") return node.text;
  if (node.type === ENTITY_REF_NODE_TYPE) return String(node.attrs?.label ?? "");
  if (node.type === DATE_TOKEN_NODE_TYPE) return String(node.attrs?.date ?? "");
  if (node.type === "hardBreak") return " ";
  const inner = (node.content ?? []).map(wordsOf);
  // Bold in the middle of a word is still one word; two lines or two cells are not.
  const holdsText = (node.content ?? []).some((child) => typeof child.text === "string" || child.type === ENTITY_REF_NODE_TYPE);
  return inner.join(holdsText ? "" : " ");
}

// Knows where words end in languages that put no spaces between them.
const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "word" }) : null;

/** How many words these blocks hold. */
export function countWords(contents: readonly (string | null | undefined)[]): number {
  let count = 0;
  for (const content of contents) {
    const text = wordsOf(normalizeNoteDocument(content) as Node);
    if (!text.trim()) continue;
    if (segmenter && /[^\p{Script=Latin}\p{N}\p{P}\p{S}\p{Z}\s]/u.test(text)) {
      for (const { isWordLike } of segmenter.segment(text)) if (isWordLike) count += 1;
    } else {
      count += text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
    }
  }
  return count;
}

/** "312 words, 2 min read", or null for an empty note. */
export function wordCountLabel(words: number): string | null {
  if (words === 0) return null;
  return `${words.toLocaleString()} ${words === 1 ? "word" : "words"}, ${Math.max(1, Math.round(words / WORDS_A_MINUTE))} min read`;
}
