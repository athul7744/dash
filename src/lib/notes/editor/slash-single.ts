/**
 * Slash-command detection + application for the single-document editor.
 *
 * A command starts with a "/" that opens a line or follows a space, and runs up
 * to the caret. The rest of the line stays: a date goes in where it was typed, a
 * heading or a checkbox changes the line it is in, and a block that holds no text
 * (a table, a divider) opens below.
 */

import type { Editor } from "@tiptap/core";
import { getText, getTextSerializersFromSchema } from "@tiptap/core";
import { Selection, TextSelection } from "@tiptap/pm/state";

import type { SlashCommand } from "@/components/notes/NoteBlockEditorSlash";
import { BLOCK_NODE_TYPE } from "@/lib/notes/editor/block-document";
import { createEmptyTextBlock, LINE_TYPES } from "@/lib/notes/editor/block-commands";
import { TASK_EMBED_NODE_TYPE } from "@/lib/notes/editor/task-embed";

export interface SlashContext {
  /** Text between the "/" and the caret. */
  query: string;
  /** The "/" and the caret. */
  from: number;
  to: number;
  /** Position just before the line, and before the block that holds it. */
  linePos: number;
  blockPos: number;
  /** In a table cell or a quote, which can take a date but can't change kind. */
  inlineOnly: boolean;
}

/** The command being typed at the caret, or null. */
export function getSlashContext(editor: Editor): SlashContext | null {
  const { selection, schema } = editor.state;
  if (!selection.empty) return null;

  const { $from } = selection;
  const line = $from.parent;
  if (!LINE_TYPES.has(line.type.name)) return null;
  if (schema.marks.code?.isInSet($from.marks())) return null;

  // A chip or a line break counts as a space before the "/".
  const before = line.textBetween(0, $from.parentOffset, "", "\0");
  const match = /(?:^|[\s\0])\/([^\s\0/]*)$/.exec(before);
  if (!match) return null;

  return {
    query: match[1],
    from: $from.pos - match[1].length - 1,
    to: $from.pos,
    linePos: $from.before(),
    blockPos: $from.before($from.depth - 1),
    inlineOnly: $from.node(-1).type.name !== BLOCK_NODE_TYPE,
  };
}

/**
 * Swap the slash text described by `ctx` for what `command` makes. False, with nothing
 * changed, when that text is no longer there: a picker or a fetch can outlast the note,
 * or a change from another device can arrive under it.
 */
export function applySlashCommand(editor: Editor, command: SlashCommand, ctx: SlashContext): boolean {
  const { schema, view } = editor;
  const { linePos, blockPos } = ctx;
  const { doc } = editor.state;
  if (editor.isDestroyed || ctx.to > doc.content.size) return false;
  const $from = doc.resolve(ctx.from);
  if ($from.depth < 2 || $from.before() !== linePos || $from.parent.textBetween($from.parentOffset, $from.parentOffset + ctx.to - ctx.from, "", "\0") !== `/${ctx.query}`) return false;
  const tr = editor.state.tr.delete(ctx.from, ctx.to);
  const line = tr.doc.nodeAt(linePos)!;
  const node = schema.nodeFromJSON(command.createContent().content![0]);
  const blockType = command.blockType ?? "text";

  if (command.section === "dates" || command.custom === "link") {
    tr.insert(ctx.from, node.content);
    tr.setSelection(TextSelection.create(tr.doc, ctx.from + node.content.size));
  } else if (command.section === "color") {
    const color = command.id === "color-none" ? null : command.id.replace(/^color-/, "");
    tr.setNodeMarkup(linePos, undefined, { ...line.attrs, color });
    tr.setSelection(TextSelection.create(tr.doc, ctx.from));
  } else if (node.isTextblock && !node.type.spec.code && !command.custom) {
    tr.setNodeMarkup(linePos, node.type, { ...node.attrs, color: line.attrs.color ?? null });
    tr.setNodeAttribute(blockPos, "blockType", blockType);
    tr.setSelection(TextSelection.create(tr.doc, ctx.from));
  } else if (node.type.spec.code) {
    const text = getText(line, { textSerializers: getTextSerializersFromSchema(schema) });
    tr.replaceWith(linePos, linePos + line.nodeSize, node.type.create(node.attrs, text ? schema.text(text) : null));
    tr.setNodeAttribute(blockPos, "blockType", blockType);
    tr.setSelection(TextSelection.create(tr.doc, linePos + 1 + text.length));
  } else if (node.type.name === "blockquote") {
    tr.replaceWith(linePos, linePos + line.nodeSize, node.type.create(node.attrs, schema.nodes.paragraph.create(null, line.content)));
    tr.setNodeAttribute(blockPos, "blockType", blockType);
    tr.setSelection(TextSelection.create(tr.doc, ctx.from + 1));
  } else {
    // A block that holds none of the line's text: on the line if it is empty, else below it.
    let at = blockPos;
    if (line.content.size === 0) {
      tr.replaceWith(linePos, linePos + line.nodeSize, node);
      tr.setNodeAttribute(blockPos, "blockType", blockType);
    } else {
      const block = tr.doc.nodeAt(blockPos)!;
      // Above the blocks nested under the line, as Enter does.
      at = block.childCount > 1 ? linePos + line.nodeSize : blockPos + block.nodeSize;
      tr.insert(at, schema.nodes[BLOCK_NODE_TYPE].create({ blockId: null, blockType }, node));
    }
    const end = at + tr.doc.nodeAt(at)!.nodeSize;
    // Never the last thing in the note: there would be no line to go on from.
    if (!command.custom && end === tr.doc.content.size) tr.insert(end, createEmptyTextBlock(schema));
    // A divider, a query or a task is done; a table, a formula or an empty line is there to fill in.
    const done = node.type.name === "horizontalRule" || node.type.name === TASK_EMBED_NODE_TYPE || blockType === "query";
    tr.setSelection(Selection.near(tr.doc.resolve(done ? end : at + 1), 1));
  }

  view.dispatch(tr.scrollIntoView());
  view.focus();
  return true;
}
