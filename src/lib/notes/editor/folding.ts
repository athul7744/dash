/**
 * Folding: hide what stands under a heading, or the blocks nested under a line.
 *
 * What is folded is how one device shows a note, not part of the note. So it lives in
 * `localStorage`, by block id, and folding never saves, syncs or counts as an edit.
 *
 * A heading takes the blocks nested in it and those after it, up to the next heading
 * of its level or higher. Hidden blocks stay in the document. If the caret or anything
 * else lands on one, the sections around it open.
 */

import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, Selection, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

import { BLOCK_NODE_TYPE } from "@/lib/notes/editor/block-document";

const STORE_KEY = "note-folds";
/** The oldest are forgotten past this, since a deleted note never takes its own away. */
const MOST_KEPT = 1_000;

export interface Section {
  blockId: string;
  /** Where the block with the visible line starts, and that line's end. */
  pos: number;
  lineEnd: number;
  /** What folding hides, in document order. */
  hides: { from: number; to: number }[];
  /** How many lines that is. */
  count: number;
}

interface FoldState {
  folded: ReadonlySet<string>;
  sections: Section[];
  decorations: DecorationSet;
}

type FoldMeta = { fold?: string[]; unfold?: string[]; reveal?: number };

export const foldKey = new PluginKey<FoldState>("noteFolding");

const isBlock = (node: PMNode) => node.type.name === BLOCK_NODE_TYPE;

function linesIn(block: PMNode): number {
  let count = 1;
  block.forEach((child) => {
    if (isBlock(child)) count += linesIn(child);
  });
  return count;
}

/** Everything in the note that can fold, top to bottom. */
export function sectionsOf(doc: PMNode): Section[] {
  const sections: Section[] = [];

  const visit = (parent: PMNode, start: number) => {
    const blocks: { node: PMNode; pos: number; level: number }[] = [];
    parent.forEach((node, offset) => {
      if (!isBlock(node)) return;
      const line = node.firstChild;
      blocks.push({ node, pos: start + offset, level: line?.type.name === "heading" ? Number(line.attrs.level) || 1 : 0 });
    });
    blocks.forEach(({ node, pos, level }, i) => {
      const hides: Section["hides"] = [];
      let count = linesIn(node) - 1;
      let lineEnd = pos + 1;
      node.forEach((child, offset) => {
        if (isBlock(child)) hides.push({ from: pos + 1 + offset, to: pos + 1 + offset + child.nodeSize });
        else lineEnd = pos + 1 + offset + child.nodeSize;
      });
      if (level > 0) {
        for (const next of blocks.slice(i + 1)) {
          if (next.level > 0 && next.level <= level) break;
          hides.push({ from: next.pos, to: next.pos + next.node.nodeSize });
          count += linesIn(next.node);
        }
      }
      const blockId = node.attrs.blockId as string | null;
      if (blockId && hides.length > 0) sections.push({ blockId, pos, lineEnd, hides, count });
      visit(node, pos + 1);
    });
  };
  visit(doc, 0);
  return sections;
}

const hidesPos = (section: Section, pos: number) => section.hides.some(({ from, to }) => pos > from && pos < to);

function decorate(doc: PMNode, sections: Section[], folded: ReadonlySet<string>): DecorationSet {
  const away = new Set<number>();
  const decorations = sections.map(({ blockId, pos, hides, count }) => {
    const isFolded = folded.has(blockId);
    if (isFolded) for (const { from } of hides) away.add(from);
    const node = doc.nodeAt(pos)!;
    return Decoration.node(pos, pos + node.nodeSize, { class: isFolded ? "can-fold is-folded" : "can-fold" }, { isFolded, count });
  });
  for (const pos of away) decorations.push(Decoration.node(pos, pos + doc.nodeAt(pos)!.nodeSize, { class: "is-folded-away" }));
  return DecorationSet.create(doc, decorations);
}

// ─── What this device has folded ─────────────────────────────────────────────

function readFolds(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORE_KEY) ?? "[]");
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function saveFolds(before: ReadonlySet<string>, after: ReadonlySet<string>): void {
  const kept = readFolds().filter((id) => !before.has(id) || after.has(id));
  const added = [...after].filter((id) => !before.has(id) && !kept.includes(id));
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify([...kept, ...added].slice(-MOST_KEPT)));
  } catch {
    // Folding still works; it just isn't remembered.
  }
}

// ─── The plugin ──────────────────────────────────────────────────────────────

export const Folding = Extension.create({
  name: "noteFolding",

  addKeyboardShortcuts() {
    return { "Mod-.": () => toggleFoldAtCaret(this.editor.view) };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin<FoldState>({
        key: foldKey,
        state: {
          init: (_config, state) => {
            const folded = new Set(readFolds());
            const sections = sectionsOf(state.doc);
            return { folded, sections, decorations: decorate(state.doc, sections, folded) };
          },
          apply(tr, before, _old, state) {
            const meta = tr.getMeta(foldKey) as FoldMeta | undefined;
            if (!meta && !tr.docChanged && !tr.selectionSet) return before;

            const sections = tr.docChanged ? sectionsOf(tr.doc) : before.sections;
            const folded = new Set(before.folded);
            for (const id of meta?.fold ?? []) folded.add(id);
            for (const id of meta?.unfold ?? []) folded.delete(id);

            const shown: number[] = meta?.reveal === undefined ? [] : [meta.reveal];
            // Changes from another device put the caret near where it was, which nobody asked to see.
            if (state.selection.empty && tr.getMeta("addToHistory") !== false) shown.push(state.selection.head);
            for (const section of sections) {
              if (folded.has(section.blockId) && shown.some((pos) => hidesPos(section, pos))) folded.delete(section.blockId);
            }

            const same = folded.size === before.folded.size && [...folded].every((id) => before.folded.has(id));
            if (same && !tr.docChanged) return before;
            return { folded: same ? before.folded : folded, sections, decorations: decorate(tr.doc, sections, folded) };
          },
        },
        props: {
          decorations: (state) => foldKey.getState(state)?.decorations,
        },
        view: () => ({
          update(view, old) {
            const before = foldKey.getState(old)?.folded;
            const after = foldKey.getState(view.state)?.folded;
            if (before && after && before !== after) saveFolds(before, after);
          },
        }),
      }),
    ];
  },
});

// ─── Commands ────────────────────────────────────────────────────────────────

/** Fold these, first moving a caret that would end up hidden to the end of the line that stays. */
function fold(view: EditorView, sections: Section[]): void {
  const tr = view.state.tr.setMeta(foldKey, { fold: sections.map(({ blockId }) => blockId) } satisfies FoldMeta);
  const outer = sections.find((section) => hidesPos(section, tr.selection.head));
  if (outer) tr.setSelection(Selection.near(tr.doc.resolve(outer.lineEnd), -1));
  view.dispatch(tr);
}

const foldStateOf = (state: EditorState) => foldKey.getState(state);

/** Fold or open the section whose line is in the block at `pos`. */
export function toggleFold(view: EditorView, pos: number): boolean {
  const state = foldStateOf(view.state);
  const section = state?.sections.find((s) => s.pos === pos);
  if (!state || !section) return false;
  if (state.folded.has(section.blockId)) view.dispatch(view.state.tr.setMeta(foldKey, { unfold: [section.blockId] } satisfies FoldMeta));
  else fold(view, [section]);
  return true;
}

/** The same for the innermost section the caret is in, its own line included. */
function toggleFoldAtCaret(view: EditorView): boolean {
  const { head } = view.state.selection;
  const section = foldStateOf(view.state)?.sections.findLast((s) => (head > s.pos && head <= s.lineEnd) || hidesPos(s, head));
  return section ? toggleFold(view, section.pos) : false;
}

export function setAllFolded(view: EditorView, folded: boolean): void {
  const sections = foldStateOf(view.state)?.sections ?? [];
  if (folded) fold(view, sections);
  else view.dispatch(view.state.tr.setMeta(foldKey, { unfold: sections.map(({ blockId }) => blockId) } satisfies FoldMeta));
}

/** What the note's menu can offer. */
export function foldingIn(state: EditorState): { any: boolean; folded: boolean } {
  const { sections = [], folded = new Set<string>() } = foldStateOf(state) ?? {};
  return { any: sections.length > 0, folded: sections.some(({ blockId }) => folded.has(blockId)) };
}

/** Open whatever hides `pos`. */
export function reveal(view: EditorView, pos: number): void {
  const state = foldStateOf(view.state);
  if (state?.sections.some((s) => state.folded.has(s.blockId) && hidesPos(s, pos))) {
    view.dispatch(view.state.tr.setMeta(foldKey, { reveal: pos } satisfies FoldMeta));
  }
}
