/**
 * What the phone's tool bar does to the open document: open the insert menu,
 * start a link, and turn lines into a checklist.
 *
 * The bar is pressed as often with no caret in the text as with one, so every
 * tool takes `atCaret`. Without it, the tool works at the end of the note, where
 * the next line would be written.
 *
 * Each one leaves the caret where typing should carry on and focuses the editor
 * in the same tick: a phone only raises its keyboard from inside the tap.
 */

import type { Editor } from "@tiptap/core";
import type { Node as PMNode, ResolvedPos, Schema } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { Selection, TextSelection } from "@tiptap/pm/state";

import { getPageReferenceQuery } from "@/lib/notes/editor-document-helpers";
import { BLOCK_NODE_TYPE } from "@/lib/notes/editor/block-document";
import { INK_MARKS, isInkColor, type InkColor, type InkKind } from "@/lib/notes/editor/ink";

/** Lines that can become a checkbox, and back. */
const CHECKLIST_LINES = new Set(["paragraph", "heading", "taskLine"]);

function emptyBlock(schema: Schema, line: "paragraph" | "taskLine" = "paragraph"): PMNode {
  return schema.nodes[BLOCK_NODE_TYPE].create(
    { blockId: null, blockType: line === "taskLine" ? "task" : "text" },
    schema.nodes[line].create(),
  );
}

function blockDepth($pos: ResolvedPos): number | null {
  for (let depth = $pos.depth; depth >= 1; depth -= 1) {
    if ($pos.node(depth).type.name === BLOCK_NODE_TYPE) return depth;
  }
  return null;
}

/**
 * Put an empty line of the given kind where the next one belongs, and the caret
 * in it: after the block the caret is in, or at the end of the note. An empty
 * paragraph already standing there is used rather than left as a gap.
 */
function openLine(editor: Editor, tr: Transaction, atCaret: boolean, line: "paragraph" | "taskLine"): void {
  const { schema } = editor.state;
  const { $from } = tr.selection;
  const depth = atCaret ? blockDepth($from) : null;

  if (depth === null) {
    const last = tr.doc.lastChild;
    const isEmpty = last?.type.name === BLOCK_NODE_TYPE && last.childCount === 1
      && last.firstChild?.type.name === "paragraph" && last.firstChild.content.size === 0;
    if (last && isEmpty) {
      const blockPos = tr.doc.content.size - last.nodeSize;
      if (line === "taskLine") toLine(tr, blockPos + 1, schema, "taskLine");
      tr.setSelection(TextSelection.create(tr.doc, blockPos + 2));
      return;
    }
  }

  const at = depth === null ? tr.doc.content.size : $from.after(depth);
  tr.insert(at, emptyBlock(schema, line));
  tr.setSelection(Selection.near(tr.doc.resolve(at + 2)));
}

/** Change one line's kind in place, and its block's type with it. */
function toLine(tr: Transaction, linePos: number, schema: Schema, line: "paragraph" | "taskLine"): void {
  tr.setNodeMarkup(linePos, schema.nodes[line], { color: tr.doc.nodeAt(linePos)?.attrs.color ?? null });
  tr.setNodeAttribute(linePos - 1, "blockType", line === "taskLine" ? "task" : "text");
}

function finish(editor: Editor, tr: Transaction): void {
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
}

/**
 * Open the slash menu. The menu follows a "/" at the start of an empty line, so
 * this makes sure there is one; pressed again, it takes the "/" away.
 */
export function openInsertMenu(editor: Editor, atCaret: boolean): void {
  const tr = editor.state.tr;
  const { $from, empty } = tr.selection;
  const line = $from.parent;
  const block = blockDepth($from);
  // A block's own line, rather than one in a table cell, a quote or code.
  const onParagraph = atCaret && empty && line.type.name === "paragraph" && block !== null && $from.depth === block + 1;

  if (onParagraph && line.textContent === "/") {
    finish(editor, tr.delete($from.start(), $from.end()));
    return;
  }
  if (!onParagraph || line.content.size > 0) openLine(editor, tr, atCaret, "paragraph");
  finish(editor, tr.insertText("/"));
}

/**
 * Open the link picker by typing its `[[`. Selected words become its search, so
 * "link this" works on a word already written.
 */
export function startLink(editor: Editor, atCaret: boolean): void {
  const tr = editor.state.tr;
  if (atCaret && getPageReferenceQuery(editor)) {
    editor.view.focus();
    return;
  }

  const { $from, $to } = tr.selection;
  const takesLinks = atCaret && $from.parent.isTextblock && !$from.parent.type.spec.code && $from.sameParent($to);
  if (!takesLinks) openLine(editor, tr, atCaret, "paragraph");

  const { from, to } = tr.selection;
  const before = tr.selection.$from.parent.textBetween(0, tr.selection.$from.parentOffset, "", "\0");
  const opening = before && !/\s$/.test(before) ? " [[" : "[[";
  tr.insertText(opening, from, from);
  tr.setSelection(TextSelection.create(tr.doc, to + opening.length));
  finish(editor, tr);
}

/**
 * Turn the lines in the selection into checkboxes, or back into text when they
 * all are already. Anywhere a line can't become one (a table, code, a quote),
 * a new checkbox opens below.
 */
export function toggleChecklist(editor: Editor, atCaret: boolean): void {
  const { schema } = editor.state;
  const tr = editor.state.tr;
  const lines: { pos: number; isTask: boolean }[] = [];

  if (atCaret) {
    tr.doc.nodesBetween(tr.selection.from, tr.selection.to, (node, pos, parent) => {
      if (parent?.type.name === BLOCK_NODE_TYPE && CHECKLIST_LINES.has(node.type.name)) {
        lines.push({ pos, isTask: node.type.name === "taskLine" });
      }
      return node.type.name === BLOCK_NODE_TYPE || node.type.name === "doc";
    });
  }

  if (lines.length === 0) {
    openLine(editor, tr, atCaret, "taskLine");
  } else {
    // Changing a line's kind keeps its size, so the positions stay good.
    const next = lines.every((line) => line.isTask) ? "paragraph" : "taskLine";
    for (const line of lines) {
      if (next === "paragraph" || !line.isTask) toLine(tr, line.pos, schema, next);
    }
  }
  finish(editor, tr);
}

/** The colours at the caret, or at the start of the selection. */
export function inkAt(editor: Editor): Record<InkKind, InkColor | null> {
  const of = (kind: InkKind) => {
    const color: unknown = editor.getAttributes(INK_MARKS[kind]).color;
    return isInkColor(color) ? color : null;
  };
  return { text: of("text"), highlight: of("highlight") };
}

/** Colour the selected words, or with none selected, what is typed next. Null takes the colour off. */
export function setInk(editor: Editor, atCaret: boolean, kind: InkKind, color: InkColor | null): void {
  const chain = editor.chain().focus(atCaret ? null : "end");
  if (color) chain.setMark(INK_MARKS[kind], { color }).run();
  else chain.unsetMark(INK_MARKS[kind]).run();
}
