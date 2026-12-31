/**
 * Find in note: marks every place the words stand and steps through them. Case and
 * accents don't matter. A chip or a card counts as one match when its own words match.
 */

import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

import { ENTITY_REF_NODE_TYPE } from "@/lib/links/tokens";
import { DATE_TOKEN_NODE_TYPE } from "@/lib/notes/date-tokens";
import { reveal } from "@/lib/notes/editor/folding";
import { BOOKMARK_EMBED_NODE_TYPE, embedText, TASK_EMBED_NODE_TYPE } from "@/lib/notes/editor/entity-embed";
import { LINK_EMBED_NODE_TYPE, linkEmbedSearchText, parseLinkEmbedAttrs } from "@/lib/notes/link-embed";

export interface FindMatch {
  from: number;
  to: number;
  /** A whole node rather than some of its text. */
  node?: true;
}

export interface FindState {
  query: string;
  matches: FindMatch[];
  /** The one being shown; -1 when nothing matches. */
  index: number;
  decorations: DecorationSet;
}

type FindMeta = { query: string } | { step: 1 | -1 };

const findKey = new PluginKey<FindState>("noteFind");
const CLOSED: FindState = { query: "", matches: [], index: -1, decorations: DecorationSet.empty };

/** One letter as it is compared. Always as long as it was, so places in the text still hold. */
function plainLetter(letter: string): string {
  const plain = letter.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return plain.length === letter.length ? plain : letter;
}
export const plainText = (text: string) => Array.from(text, plainLetter).join("");

function wordsOf(node: PMNode): string {
  switch (node.type.name) {
    case ENTITY_REF_NODE_TYPE:
      return String(node.attrs.label ?? "");
    case TASK_EMBED_NODE_TYPE:
    case BOOKMARK_EMBED_NODE_TYPE:
      return embedText(node.attrs);
    case DATE_TOKEN_NODE_TYPE:
      return String(node.attrs.date ?? "");
    case LINK_EMBED_NODE_TYPE:
      return linkEmbedSearchText(parseLinkEmbedAttrs(node.attrs));
    case "mathInline":
    case "mathBlock":
      return String(node.attrs.latex ?? "");
    case "image":
      return String(node.attrs.alt ?? "");
    default:
      return "";
  }
}

export function findMatches(doc: PMNode, query: string): FindMatch[] {
  const wanted = plainText(query);
  if (!wanted.trim()) return [];
  const matches: FindMatch[] = [];
  doc.descendants((node, pos) => {
    if (node.isTextblock) {
      // Bold in the middle of a word splits the text, not the word. A chip is one letter nothing matches.
      const text = plainText(node.textBetween(0, node.content.size, "", "\ufffc"));
      for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + wanted.length)) {
        matches.push({ from: pos + 1 + at, to: pos + 1 + at + wanted.length });
      }
    } else if (node.isAtom && !node.isText && plainText(wordsOf(node)).includes(wanted)) {
      matches.push({ from: pos, to: pos + node.nodeSize, node: true });
    }
    return true;
  });
  return matches.sort((a, b) => a.from - b.from);
}

export const FindInNote = Extension.create({
  name: "noteFind",

  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key: findKey,
        state: {
          init: () => CLOSED,
          apply(tr, before) {
            const meta = tr.getMeta(findKey) as FindMeta | undefined;
            if (!meta && (!tr.docChanged || !before.query)) return before;

            const query = meta && "query" in meta ? meta.query : before.query;
            if (!query) return CLOSED;
            const matches = meta && "step" in meta && !tr.docChanged ? before.matches : findMatches(tr.doc, query);
            let index = -1;
            if (matches.length > 0) {
              if (meta && "step" in meta) index = (before.index + meta.step + matches.length) % matches.length;
              else {
                // Typing on keeps the place; the first word starts from the top.
                const from = before.matches[before.index]?.from;
                index = from === undefined ? 0 : Math.max(0, matches.findIndex((match) => match.from >= tr.mapping.map(from)));
              }
            }
            const decorations = matches.map(({ from, to, node }, i) => {
              const attrs = { class: i === index ? "note-find note-find-current" : "note-find" };
              return node ? Decoration.node(from, to, attrs) : Decoration.inline(from, to, attrs);
            });
            return { query, matches, index, decorations: DecorationSet.create(tr.doc, decorations) };
          },
        },
        props: { decorations: (state) => findKey.getState(state)?.decorations },
      }),
    ];
  },
});

export const findStateOf = (view: EditorView): FindState => findKey.getState(view.state) ?? CLOSED;

/** Bring the match being shown into view, opening what hides it. */
function show(view: EditorView): void {
  const { matches, index } = findStateOf(view);
  const match = matches[index];
  if (!match) return;
  reveal(view, match.from + (match.node ? 0 : 1));
  const element = view.dom.querySelector(".note-find-current");
  const scroller = view.dom.closest<HTMLElement>("[data-note-scroller]");
  if (!element || !scroller) return;
  const at = element.getBoundingClientRect();
  const box = scroller.getBoundingClientRect();
  // Already in the upper part, clear of the bar and of a keyboard: the page stays still.
  if (at.top >= box.top + 72 && at.bottom <= box.top + box.height * 0.6) return;
  scroller.scrollTop += at.top - box.top - box.height * 0.3;
}

export function setFindQuery(view: EditorView, query: string): void {
  view.dispatch(view.state.tr.setMeta(findKey, { query } satisfies FindMeta));
  show(view);
}

export function stepFind(view: EditorView, step: 1 | -1): void {
  view.dispatch(view.state.tr.setMeta(findKey, { step } satisfies FindMeta));
  show(view);
}
