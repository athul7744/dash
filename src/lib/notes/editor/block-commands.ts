/**
 * Native block structural commands for the single-document editor.
 *
 * Blocks nest directly (`block = blockContent+ block*`), so ProseMirror's
 * list-item commands don't apply — these operate on the block tree via
 * transforms. All are plain ProseMirror commands `(state, dispatch) => boolean`
 * so they compose in a keymap and are covered by the native undo history.
 *
 * Enter/Backspace only act on a block's own paragraph/heading "line". When the
 * cursor is in a code block, table, task list, or blockquote, the commands
 * return false so those nodes keep their native ProseMirror behavior (newline
 * in code, new table row, new task item, lift-out of a quote, …).
 *
 * The stable-id plugin reassigns ids for any block a split clones, so the
 * original block keeps its id/edges and the new one gets a fresh id.
 */

import type { InkColor } from "@/lib/notes/editor/ink";
import type { CalloutKind } from "@/lib/notes/editor/callout";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { NodeSelection, Selection, TextSelection } from "@tiptap/pm/state";
import { canSplit } from "@tiptap/pm/transform";
import type { Fragment, Node as PMNode, ResolvedPos, Schema } from "@tiptap/pm/model";

import { BLOCK_NODE_TYPE } from "./block-document";

type Dispatch = (tr: Transaction) => void;
export type BlockCommand = (state: EditorState, dispatch?: Dispatch) => boolean;

/** A fresh empty text block (`block > paragraph`) with an unstamped id. */
export function createEmptyTextBlock(schema: Schema): PMNode {
  return schema.nodes[BLOCK_NODE_TYPE].create(
    { blockId: null, blockType: "text" },
    schema.nodes.paragraph.create(),
  );
}

/** The nodes that are a block's own line of text. */
export const LINE_TYPES = new Set(["paragraph", "heading", "taskLine"]);
// Content nodes that hold multiple inner lines (quote paragraphs). Their
// block-level enter/backspace exits need explicit handling because native lift
// commands misbehave inside the `block` wrapper. Task items are their OWN blocks
// now (taskLine, a plain line), so only blockquote remains a wrapper.
const WRAPPER_TYPES = new Set(["blockquote"]);

/** Depth of the nearest `block` ancestor enclosing the position, or null. */
function blockDepthAt($pos: ResolvedPos): number | null {
  for (let depth = $pos.depth; depth >= 1; depth -= 1) {
    if ($pos.node(depth).type.name === BLOCK_NODE_TYPE) return depth;
  }
  return null;
}

type WrapperInfo = {
  wrapper: PMNode;
  wrapperPos: number; // position before the wrapper content node
  item: PMNode; // the inner item (taskItem) or line (paragraph in a quote)
  itemDepth: number;
  itemIndex: number; // index of the item within the wrapper
  childCount: number; // number of items/lines in the wrapper
  singleLine: boolean; // the wrapper effectively holds one text line
};

/** Describe a taskList/blockquote content node the cursor sits inside, or null. */
function wrapperInfoAt($from: ResolvedPos, blockDepth: number): WrapperInfo | null {
  const wrapper = $from.node(blockDepth + 1);
  if (!wrapper || !WRAPPER_TYPES.has(wrapper.type.name)) return null;
  if ($from.depth < blockDepth + 2) return null;
  const itemDepth = blockDepth + 2;
  const item = $from.node(itemDepth);
  const childCount = wrapper.childCount;
  const singleLine = childCount === 1 && (wrapper.type.name === "blockquote" || item.childCount === 1);
  return {
    wrapper,
    wrapperPos: $from.before(blockDepth + 1),
    item,
    itemDepth,
    itemIndex: $from.index(blockDepth + 1),
    childCount,
    singleLine,
  };
}

/**
 * Enter inside a task list / blockquote. Only the exit cases are handled here;
 * a non-empty item returns false so native splitListItem / split creates the
 * next item or quote line.
 *  - empty single-item wrapper → convert the block to an empty paragraph (exit);
 *  - empty last item of many → drop it and open a new empty block after;
 *  - empty middle item → native (new item).
 */
function wrapperEnter(state: EditorState, dispatch: Dispatch | undefined, $from: ResolvedPos, blockDepth: number): boolean {
  const info = wrapperInfoAt($from, blockDepth);
  if (!info) return false;

  if ($from.parent.content.size !== 0) {
    // Non-empty line. A blockquote needs an explicit paragraph split — Tiptap's
    // core splitBlock fallback throws inside the block wrapper. Task lists defer
    // to the native splitListItem handler (which works).
    if (info.wrapper.type.name === "blockquote" && canSplit(state.doc, $from.pos, 1)) {
      if (dispatch) dispatch(state.tr.split($from.pos, 1).scrollIntoView());
      return true;
    }
    return false;
  }

  const paragraph = state.schema.nodes.paragraph;

  if (info.childCount === 1) {
    if (dispatch) {
      const tr = state.tr.replaceWith(info.wrapperPos, info.wrapperPos + info.wrapper.nodeSize, paragraph.create());
      tr.setSelection(TextSelection.near(tr.doc.resolve(info.wrapperPos + 1)));
      dispatch(tr.scrollIntoView());
    }
    return true;
  }
  if (info.itemIndex === info.childCount - 1) {
    if (dispatch) {
      const itemStart = $from.before(info.itemDepth);
      const blockEnd = $from.after(blockDepth);
      const tr = state.tr.delete(itemStart, itemStart + info.item.nodeSize);
      const insertAt = tr.mapping.map(blockEnd);
      tr.insert(insertAt, createEmptyTextBlock(state.schema));
      tr.setSelection(Selection.near(tr.doc.resolve(insertAt + 2)));
      dispatch(tr.scrollIntoView());
    }
    return true;
  }
  return false; // middle empty item → native new item
}

/**
 * Backspace at the start of a task list / blockquote line. Handles the cases
 * the native list keymap gets wrong inside the block wrapper (it lifts the item
 * into a child of the previous block):
 *  - single-line wrapper → unwrap the block to a plain paragraph (keep text);
 *  - empty item, not first → drop it, caret to the end of the previous item;
 *  - empty first item of many → drop it, caret to the block/line above.
 * Non-empty multi-item items fall through to native (join within the list).
 */
function wrapperBackspace(state: EditorState, dispatch: Dispatch | undefined, $from: ResolvedPos, blockDepth: number): boolean {
  if ($from.parentOffset !== 0) return false;
  const info = wrapperInfoAt($from, blockDepth);
  if (!info) return false;

  // Single-line task/quote block → unwrap to a paragraph.
  if (info.singleLine) {
    if (dispatch) {
      const paragraph = state.schema.nodes.paragraph;
      const tr = state.tr.replaceWith(
        info.wrapperPos,
        info.wrapperPos + info.wrapper.nodeSize,
        paragraph.create(null, $from.parent.content),
      );
      tr.setSelection(TextSelection.near(tr.doc.resolve(info.wrapperPos + 1)));
      dispatch(tr.scrollIntoView());
    }
    return true;
  }

  // Multi-item wrapper, cursor at the start of an item. Handle it here (never
  // fall through) so the native list keymap can't lift the item into a child of
  // the previous block. Scanning back from the item start lands on the previous
  // item's line, or — for the first item — the line of the block above.
  if (dispatch) {
    const itemStart = $from.before(info.itemDepth);
    const itemEnd = itemStart + info.item.nodeSize;
    const $prev = previousLinePos(state.doc, itemStart);
    // A line strictly above this item that we can merge text into.
    const hasPrevLine = !!$prev && $prev.pos < itemStart && LINE_TYPES.has($prev.parent.type.name);
    const empty = $from.parent.content.size === 0;

    if (empty) {
      // Drop the empty item; step the caret to the line above if there is one.
      const tr = state.tr.delete(itemStart, itemEnd);
      if (hasPrevLine) tr.setSelection(TextSelection.near(tr.doc.resolve($prev!.pos)));
      dispatch(tr.scrollIntoView());
    } else if (hasPrevLine) {
      // Merge this item's text into the previous line, then drop the item.
      const tail = state.doc.slice($from.start(), $from.end()).content;
      const tr = state.tr.delete(itemStart, itemEnd);
      tr.insert($prev!.pos, tail);
      tr.setSelection(TextSelection.create(tr.doc, $prev!.pos));
      dispatch(tr.scrollIntoView());
    }
    // else: non-empty item with nothing above (top of the document) → no-op,
    // which is correct and avoids the native lift-into-child.
  }
  return true;
}

function hasChildBlocks(block: PMNode): boolean {
  return block.childCount > 1 && block.lastChild?.type.name === BLOCK_NODE_TYPE;
}

/** Resolved position at the end of the text line immediately before `pos`. */
function previousLinePos(doc: PMNode, pos: number): ResolvedPos | null {
  const near = Selection.near(doc.resolve(pos), -1);
  const $head = (near as { $head?: ResolvedPos }).$head;
  return $head ?? null;
}

/** Insert a fresh empty paragraph block right after the block at `blockDepth`. */
function insertBlockAfter(state: EditorState, dispatch: Dispatch | undefined, $pos: ResolvedPos, blockDepth: number): boolean {
  const insertAt = $pos.after(blockDepth);
  if (dispatch) {
    const tr = state.tr.insert(insertAt, createEmptyTextBlock(state.schema));
    tr.setSelection(Selection.near(tr.doc.resolve(insertAt + 2)));
    dispatch(tr.scrollIntoView());
  }
  return true;
}

/** Enter: split the current block's line at the cursor into a new block. */
export const splitBlock: BlockCommand = (state, dispatch) => {
  const { selection, schema } = state;

  // Enter on a selected atom line (divider / image) → new empty block after it.
  if (selection instanceof NodeSelection) {
    const $pos = selection.$from;
    const atomBlockDepth = blockDepthAt($pos);
    if (atomBlockDepth !== null && $pos.depth === atomBlockDepth) {
      return insertBlockAfter(state, dispatch, $pos, atomBlockDepth);
    }
    return false;
  }

  if (!selection.empty) return false;
  const { $from } = selection;

  const blockDepth = blockDepthAt($from);
  if (blockDepth === null) return false;
  // Task list / blockquote exits (empty item → exit); non-empty falls through.
  if (wrapperEnter(state, dispatch, $from, blockDepth)) return true;
  // Only a cursor directly in the block's own line (skip code/table/quote/task).
  if ($from.depth !== blockDepth + 1) return false;
  const line = $from.parent;
  if (!LINE_TYPES.has(line.type.name)) return false;

  // Enter on "```js" opens a code block. Its own shortcut never sees the key.
  const fence = line.type.name === "paragraph" && $from.pos === $from.end() ? /^```([a-z]*)$/.exec(line.textContent) : null;
  if (fence && schema.nodes.codeBlock) {
    if (dispatch) {
      const linePos = $from.before();
      const tr = state.tr.replaceWith(linePos, linePos + line.nodeSize, schema.nodes.codeBlock.create({ language: fence[1] || null }));
      tr.setSelection(TextSelection.create(tr.doc, linePos + 1));
      dispatch(tr.scrollIntoView());
    }
    return true;
  }

  const block = $from.node(blockDepth);
  const paragraph = schema.nodes.paragraph;
  const blockType = schema.nodes[BLOCK_NODE_TYPE];

  const lineEnd = $from.end();
  const cursor = $from.pos;
  const atStart = cursor === $from.start();
  const atEnd = cursor === lineEnd;
  const isTask = line.type.name === "taskLine";
  const hasChildren = hasChildBlocks(block);

  const contentNodeEnd = $from.before() + line.nodeSize; // just after the line node
  const blockEnd = $from.after(blockDepth);

  if (dispatch) {
    const tr = state.tr;

    // Enter on an empty checkbox or colored line → leave it: turn it into a
    // plain paragraph in place.
    if ((isTask || line.attrs.color) && line.content.size === 0) {
      const contentPos = $from.before();
      tr.setNodeMarkup(contentPos, paragraph, {});
      tr.setNodeAttribute($from.before(blockDepth), "blockType", "text");
      tr.setSelection(TextSelection.near(tr.doc.resolve(contentPos + 1)));
      dispatch(tr.scrollIntoView());
      return true;
    }

    // Enter at the very start of a non-empty line: push an empty block above and
    // keep the current block (id + content) untouched. Selection maps forward.
    if (atStart && line.content.size > 0) {
      tr.insert($from.before(blockDepth), createEmptyTextBlock(schema));
      dispatch(tr.scrollIntoView());
      return true;
    }

    // The tail line: a task line splits into a new (unchecked) task block; a
    // heading split at its END becomes plain text (mid-heading stays heading); a
    // paragraph keeps its attrs (e.g. callout color) on both halves.
    const tail = state.doc.slice(cursor, lineEnd).content;
    let tailLine;
    if (isTask) tailLine = line.type.create({ checked: false }, tail);
    else if (line.type.name === "heading" && atEnd) tailLine = paragraph.create(null, tail);
    else tailLine = line.type.create(line.attrs, tail);
    const newBlock = blockType.create({ blockId: null, blockType: isTask ? "task" : "text" }, tailLine);

    // Move the tail into a new block — a first child when the block has children
    // (so it lands right under the line), else the next sibling.
    tr.delete(cursor, lineEnd);
    const insertPos = tr.mapping.map(hasChildren ? contentNodeEnd : blockEnd);
    tr.insert(insertPos, newBlock);
    tr.setSelection(Selection.near(tr.doc.resolve(insertPos + 2)));
    dispatch(tr.scrollIntoView());
  }
  return true;
};

/**
 * The sibling blocks the selection covers, and what they sit in. One block for a
 * caret; for a selection from a line into its own children, the block of that line.
 */
function selectedBlocks({ $from, $to }: Selection) {
  let depth = $from.sharedDepth($to.pos);
  while (depth >= 0 && $from.node(depth).maybeChild($from.index(depth))?.type.name !== BLOCK_NODE_TYPE) depth -= 1;
  if (depth < 0) return null;
  const parent = $from.node(depth);
  const first = $from.index(depth);
  const last = Math.max(first, $to.indexAfter(depth) - 1);
  const start = $from.posAtIndex(first, depth);
  const end = $from.posAtIndex(last + 1, depth);
  return { parent, depth, first, start, end, content: parent.content.cut(start - $from.start(depth), end - $from.start(depth)) };
}

/** Move blocks to `target` (a position outside them), and the selection with them. */
function moveBlocks(state: EditorState, dispatch: Dispatch, start: number, end: number, content: Fragment, target: number): void {
  const { selection } = state;
  const tr = state.tr.delete(start, end);
  const insertAt = tr.mapping.map(target);
  tr.insert(insertAt, content);
  const shift = insertAt - start;
  tr.setSelection(
    selection.empty || !(selection instanceof TextSelection)
      ? Selection.near(tr.doc.resolve(selection.from + shift))
      : TextSelection.create(tr.doc, selection.anchor + shift, selection.head + shift),
  );
  dispatch(tr.scrollIntoView());
}

/** Nest the selected blocks under the block above them. */
export const indentBlock: BlockCommand = (state, dispatch) => {
  const blocks = selectedBlocks(state.selection);
  if (!blocks || blocks.first === 0) return false;
  if (blocks.parent.child(blocks.first - 1).type.name !== BLOCK_NODE_TYPE) return false; // nothing block-shaped to nest under
  // Just inside the closing token of the block above.
  if (dispatch) moveBlocks(state, dispatch, blocks.start, blocks.end, blocks.content, blocks.start - 1);
  return true;
};

/** Shift-Tab: lift the selected nested blocks to sit right after their parent. */
export const outdentBlock: BlockCommand = (state, dispatch) => {
  const blocks = selectedBlocks(state.selection);
  if (!blocks || blocks.parent.type.name !== BLOCK_NODE_TYPE) return false; // not nested
  if (dispatch) moveBlocks(state, dispatch, blocks.start, blocks.end, blocks.content, state.selection.$from.after(blocks.depth));
  return true;
};

/**
 * Tab: the next cell in a table (left to the table's own key), two spaces in code,
 * and nesting everywhere else. A line with nothing to nest under keeps the caret,
 * where the browser would carry it out of the note.
 */
export const tabKey: BlockCommand = (state, dispatch) => {
  const { $from, empty } = state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) if ($from.node(depth).type.spec.tableRole) return false;
  if ($from.parent.type.spec.code && empty) dispatch?.(state.tr.insertText("  ").scrollIntoView());
  else indentBlock(state, dispatch);
  return true;
};

/** Move the current block above its previous sibling block. */
export const moveBlockUp: BlockCommand = (state, dispatch) => {
  const { $from } = state.selection;
  const blockDepth = blockDepthAt($from);
  if (blockDepth === null) return false;

  const parentDepth = blockDepth - 1;
  const parent = $from.node(parentDepth);
  const index = $from.index(parentDepth);
  if (index === 0) return false;
  if (parent.child(index - 1).type.name !== BLOCK_NODE_TYPE) return false;

  const blockStart = $from.before(blockDepth);
  const blockEnd = $from.after(blockDepth);
  const blockNode = $from.node(blockDepth);
  const prevStart = $from.posAtIndex(index - 1, parentDepth);

  if (dispatch) {
    const cursorOffset = $from.pos - blockStart;
    const tr = state.tr.delete(blockStart, blockEnd);
    tr.insert(prevStart, blockNode);
    tr.setSelection(Selection.near(tr.doc.resolve(prevStart + cursorOffset)));
    dispatch(tr.scrollIntoView());
  }
  return true;
};

/** Move the current block below its next sibling block. */
export const moveBlockDown: BlockCommand = (state, dispatch) => {
  const { $from } = state.selection;
  const blockDepth = blockDepthAt($from);
  if (blockDepth === null) return false;

  const parentDepth = blockDepth - 1;
  const parent = $from.node(parentDepth);
  const index = $from.index(parentDepth);
  const next = index + 1 < parent.childCount ? parent.child(index + 1) : null;
  if (!next || next.type.name !== BLOCK_NODE_TYPE) return false;

  const blockStart = $from.before(blockDepth);
  const blockEnd = $from.after(blockDepth);
  const blockNode = $from.node(blockDepth);
  const nextStart = $from.posAtIndex(index + 1, parentDepth);
  const nextEnd = nextStart + next.nodeSize;

  if (dispatch) {
    const cursorOffset = $from.pos - blockStart;
    const tr = state.tr.delete(blockStart, blockEnd);
    const insertAt = tr.mapping.map(nextEnd);
    tr.insert(insertAt, blockNode);
    tr.setSelection(Selection.near(tr.doc.resolve(insertAt + cursorOffset)));
    dispatch(tr.scrollIntoView());
  }
  return true;
};

/** The child `block` nodes of a block (everything after its content line). */
function childBlocksOf(block: PMNode): PMNode[] {
  const children: PMNode[] = [];
  block.forEach((child) => {
    if (child.type.name === BLOCK_NODE_TYPE) children.push(child);
  });
  return children;
}

/**
 * Delete an empty block, lifting any children to the block's position so they
 * aren't orphaned, and drop the cursor at the end of the line above.
 */
function deleteEmptyBlock(state: EditorState, dispatch: Dispatch | undefined, blockDepth: number): boolean {
  const { $from } = state.selection;
  const block = $from.node(blockDepth);
  const blockStart = $from.before(blockDepth);
  const blockEnd = $from.after(blockDepth);
  const $target = previousLinePos(state.doc, blockStart);
  if (dispatch) {
    const tr = state.tr.replaceWith(blockStart, blockEnd, childBlocksOf(block));
    if ($target) tr.setSelection(TextSelection.near(tr.doc.resolve($target.pos)));
    dispatch(tr.scrollIntoView());
  }
  return true;
}

/**
 * Merge the line at `$from` into the previous block's deepest last line. Any child
 * blocks are lifted into the current block's old position (not orphaned). An empty
 * line above is removed instead, so a heading or a checkbox stays one.
 */
function mergeIntoPrevious(state: EditorState, dispatch: Dispatch | undefined, $from: ResolvedPos): boolean {
  const blockDepth = $from.depth - 1;
  const block = $from.node(blockDepth);
  const blockStart = $from.before(blockDepth);
  const blockEnd = $from.after(blockDepth);
  const lineStart = $from.start();
  const lineEnd = $from.end();

  const $target = previousLinePos(state.doc, blockStart);
  if (!$target || !LINE_TYPES.has($target.parent.type.name)) return false;
  const holder = $target.node(-1);
  // A table cell holds paragraphs too, but the line above it isn't its own.
  if (holder.type.name !== BLOCK_NODE_TYPE && holder.type.name !== "blockquote") return false;

  if ($target.parent.type.name === "paragraph" && $target.parent.content.size === 0 && holder.type.name === BLOCK_NODE_TYPE && holder.childCount === 1) {
    if (dispatch) {
      const tr = state.tr.delete($target.before(-1), $target.after(-1));
      tr.setSelection(TextSelection.create(tr.doc, tr.mapping.map(lineStart)));
      dispatch(tr.scrollIntoView());
    }
    return true;
  }

  const targetEnd = $target.pos; // sits before blockStart, so edits after it won't move it

  if (dispatch) {
    const tail = state.doc.slice(lineStart, lineEnd).content;
    const tr = state.tr;
    // Replace the whole block with its children (lift them one level); then
    // append this line's text to the previous line. targetEnd < blockStart, so
    // it's unaffected by the replace above.
    tr.replaceWith(blockStart, blockEnd, childBlocksOf(block));
    tr.insert(targetEnd, tail);
    tr.setSelection(TextSelection.create(tr.doc, targetEnd));
    dispatch(tr.scrollIntoView());
  }
  return true;
}

/**
 * Move the caret onto the block above (its last text position, or a selection
 * of an atom like a divider/image). Used when the previous block isn't
 * text-mergeable, so native backspace doesn't fuse two block wrappers.
 */
function moveToPrevious(state: EditorState, dispatch: Dispatch | undefined, blockDepth: number): boolean {
  const { $from } = state.selection;
  const blockStart = $from.before(blockDepth);
  if (dispatch) {
    dispatch(state.tr.setSelection(Selection.near(state.doc.resolve(blockStart), -1)).scrollIntoView());
  }
  return true;
}

/** Turn the caret's heading or checkbox into a plain paragraph, caret at its start. */
function resetToParagraph(state: EditorState, dispatch: Dispatch | undefined, blockDepth: number): void {
  if (!dispatch) return;
  const { $from } = state.selection;
  const pos = $from.before();
  const tr = state.tr.setNodeMarkup(pos, state.schema.nodes.paragraph, { color: $from.parent.attrs.color ?? null });
  tr.setNodeAttribute($from.before(blockDepth), "blockType", "text");
  tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1)));
  dispatch(tr.scrollIntoView());
}

/**
 * Backspace at the start of a block's line:
 *  - empty heading → reset to a plain paragraph;
 *  - empty plain paragraph → delete it (outdent if it's a nested first child);
 *  - non-empty first child → outdent;
 *  - non-empty with a previous sibling → merge into the previous block's line;
 *  - non-empty heading or checkbox with nothing above → a plain paragraph.
 * Returns false everywhere else so default backspace (char delete) applies.
 */
export const mergeBlockBackward: BlockCommand = (state, dispatch) => {
  const { selection } = state;
  if (!selection.empty) return false;
  const { $from } = selection;

  const blockDepth = blockDepthAt($from);
  if (blockDepth === null) return false;
  // Task list / blockquote: unwrap a single-line one back to a paragraph.
  if (wrapperBackspace(state, dispatch, $from, blockDepth)) return true;
  if ($from.depth !== blockDepth + 1) return false; // only the block's own line
  const line = $from.parent;
  if (!LINE_TYPES.has(line.type.name)) return false;

  const emptyLine = line.content.size === 0;
  const parentDepth = blockDepth - 1;
  const parent = $from.node(parentDepth);
  const parentIsBlock = parent.type.name === BLOCK_NODE_TYPE;
  const index = $from.index(parentDepth);
  // In `blockContent+ block*` the content node holds index 0, so a block's first
  // CHILD block is the one whose previous sibling isn't itself a block.
  const prevSibling = index > 0 ? parent.child(index - 1) : null;
  const hasPrevBlock = prevSibling?.type.name === BLOCK_NODE_TYPE;
  const isFirstChildBlock = parentIsBlock && !hasPrevBlock;

  // Empty line.
  if (emptyLine) {
    // Empty heading or checkbox → reset to a plain paragraph (task also clears
    // its block type).
    if (line.type.name === "heading" || line.type.name === "taskLine") {
      resetToParagraph(state, dispatch, blockDepth);
      return true;
    }
    if (isFirstChildBlock) return outdentBlock(state, dispatch);
    if (hasPrevBlock) return deleteEmptyBlock(state, dispatch, blockDepth);
    return false; // first block in the doc
  }

  // Non-empty: only act at the very start of the line.
  if ($from.parentOffset !== 0 || $from.index(blockDepth) !== 0) return false;
  if (isFirstChildBlock) return outdentBlock(state, dispatch);
  if (hasPrevBlock) {
    // Merge into the previous text line; if the block above isn't text
    // (code/table/atom), move onto it rather than fuse the wrappers.
    return mergeIntoPrevious(state, dispatch, $from) || moveToPrevious(state, dispatch, blockDepth);
  }
  if (line.type.name !== "paragraph") {
    resetToParagraph(state, dispatch, blockDepth);
    return true;
  }
  return false;
};

/**
 * Delete at the end of a block's line: join the next line onto it, as Backspace
 * at the start of that one would. An empty line goes instead, and a block that
 * isn't text is moved onto rather than joined.
 */
export const mergeBlockForward: BlockCommand = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const blockDepth = blockDepthAt($from);
  if (!empty || blockDepth === null || $from.depth !== blockDepth + 1) return false;
  if (!LINE_TYPES.has($from.parent.type.name) || $from.pos !== $from.end()) return false;

  const next = Selection.findFrom(state.doc.resolve($from.after()), 1);
  if (!next) return false;

  if ($from.parent.content.size === 0 && $from.node(blockDepth).childCount === 1) {
    if (dispatch) {
      const blockStart = $from.before(blockDepth);
      const tr = state.tr.delete(blockStart, $from.after(blockDepth));
      tr.setSelection(Selection.near(tr.doc.resolve(blockStart), 1));
      dispatch(tr.scrollIntoView());
    }
    return true;
  }

  const { $from: $next } = next;
  const nextIsLine = LINE_TYPES.has($next.parent.type.name) && $next.node(-1).type.name === BLOCK_NODE_TYPE;
  if (nextIsLine && mergeIntoPrevious(state, dispatch, $next)) return true;
  dispatch?.(state.tr.setSelection(next).scrollIntoView());
  return true;
};

/**
 * Typing with a whole block selected (a divider, an image, a query) writes on a
 * new line under it. By default the first letter would take the block's place.
 */
export function typeBelowBlock(state: EditorState, dispatch: Dispatch, text: string): boolean {
  const { selection } = state;
  if (!(selection instanceof NodeSelection) || !selection.node.isBlock || !selection.node.isAtom) return false;
  return splitBlock(state, (tr) => dispatch(tr.insertText(text)));
}

/** An empty line over the block at `pos`, or under it and what is nested in it, with the caret in it. */
export function addLine(pos: number, side: "above" | "below"): BlockCommand {
  return (state, dispatch) => {
    const block = state.doc.nodeAt(pos);
    if (!block) return false;
    const at = side === "above" ? pos : pos + block.nodeSize;
    if (dispatch) {
      const tr = state.tr.insert(at, createEmptyTextBlock(state.schema));
      dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 2)).scrollIntoView());
    }
    return true;
  };
}

/** An empty line beside the block the caret is in, whatever it is. */
export function addLineAtCaret(side: "above" | "below"): BlockCommand {
  return (state, dispatch) => {
    const { $from } = state.selection;
    const depth = blockDepthAt($from);
    return depth !== null && addLine($from.before(depth), side)(state, dispatch);
  };
}

/**
 * An arrow past the first or last line of a note that starts or ends in code, a table,
 * a picture or a colored block. There is no line there to move to, so this adds one.
 * `isAtEdge` tells whether the caret is on the outer line of its text.
 */
export function arrowOut(side: "above" | "below", isAtEdge: () => boolean): BlockCommand {
  return (state, dispatch) => {
    const { selection } = state;
    const { $from } = selection;
    const isNode = selection instanceof NodeSelection;
    if (!isNode && !(selection.empty && $from.parent.isTextblock)) return false;
    const depth = blockDepthAt($from);
    if (depth === null) return false;
    // A plain line has Enter.
    if (!isNode && $from.depth === depth + 1 && LINE_TYPES.has($from.parent.type.name) && !$from.parent.attrs.color) return false;
    for (let d = 0; d < (isNode ? depth + 1 : $from.depth); d += 1) {
      const node = $from.node(d);
      // The cells of a row are side by side: any of them is on the edge.
      if (node.type.name !== "tableRow" && $from.index(d) !== (side === "above" ? 0 : node.childCount - 1)) return false;
    }
    if (!isNode && !isAtEdge()) return false;
    return addLine($from.before(1), side)(state, dispatch);
  };
}

/** A block is coloured or is a callout, never both. */
export type BlockStyle = { color: InkColor; callout?: undefined } | { callout: CalloutKind; color?: undefined };

export function blockStyle(block: PMNode): BlockStyle | null {
  const { callout, color } = block.firstChild?.attrs ?? {};
  return callout ? { callout } : color ? { color } : null;
}

/** Colour the block at `pos`, make it a callout, or with null make it plain. Each takes the place of the other. */
export function setBlockStyle(style: BlockStyle | null, pos: number): BlockCommand {
  return (state, dispatch) => {
    const { blockquote, paragraph } = state.schema.nodes;
    const at = pos + 1;
    const line = state.doc.nodeAt(pos)?.firstChild;
    if (!line) return false;
    const color = style?.color ?? null;
    const colored = (node: PMNode) => ("color" in node.attrs ? node.type.create({ ...node.attrs, color }, node.content, node.marks) : node);

    let next: PMNode | PMNode[];
    if (style?.callout) {
      if (line.type === blockquote) next = blockquote.create({ ...line.attrs, color: null, callout: style.callout }, line.content);
      else if (line.type.name === "paragraph" || line.type.name === "heading") next = blockquote.create({ callout: style.callout }, paragraph.create(null, line.content));
      else return false;
    } else if (line.attrs.callout) {
      // Out of its box: the lines it held.
      next = line.children.map(colored);
    } else {
      next = colored(line);
    }
    if (dispatch) dispatch(state.tr.replaceWith(at, at + line.nodeSize, next));
    return true;
  };
}
