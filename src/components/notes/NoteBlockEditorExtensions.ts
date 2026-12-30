import { Extension, InputRule, markPasteRule } from "@tiptap/core";
import HorizontalRule from "@tiptap/extension-horizontal-rule";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state";
import type { Node as PMNode, Schema } from "@tiptap/pm/model";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

import { BLOCK_NODE_TYPE, DEFAULT_BLOCK_TYPE, TASK_BLOCK_TYPE } from "@/lib/notes/editor/block-document";
import { parseDateToken } from "@/lib/notes/date-tokens";
import { BLOCK_COLORS } from "@/components/notes/NoteBlockEditorColor";
import { TASK_LINE_NODE } from "@/components/notes/editor/TaskLineNode";

// ---------------------------------------------------------------------------
// Regex patterns
// ---------------------------------------------------------------------------

const markdownLinkInputRegex = /(?:^|\s)\[([^\]]+)\]\((\S+?)\)$/;
const markdownLinkPasteRegex = /(?:^|\s)\[([^\]]+)\]\((\S+?)\)/g;

// ---------------------------------------------------------------------------
// Reference decorations plugin
// ---------------------------------------------------------------------------

const referenceDecorationsKey = new PluginKey("noteReferenceDecorations");

export const ReferenceDecorations = Extension.create({
  name: "referenceDecorations",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: referenceDecorationsKey,
        props: {
          decorations(state) {
            const decorations: Decoration[] = [];

            state.doc.descendants((node, pos) => {
              if (!node.isText || !node.text) {
                return;
              }

              for (const match of node.text.matchAll(/\[\[[^\]]+\]\]/g)) {
                if (match.index === undefined) continue;

                decorations.push(
                  Decoration.inline(pos + match.index, pos + match.index + match[0].length, {
                    class: "note-ref-token note-ref-token-page",
                  })
                );
              }

              for (const match of node.text.matchAll(/\{([^}]+)\}/g)) {
                if (match.index === undefined) continue;
                if (!parseDateToken(match[1])) continue;

                const start = pos + match.index;
                const end = start + match[0].length;
                decorations.push(
                  Decoration.inline(start, end, { class: "note-date-token" }),
                  // Hide the literal `{`/`}` delimiters so only the date shows.
                  Decoration.inline(start, start + 1, { class: "note-date-token-edge" }),
                  Decoration.inline(end - 1, end, { class: "note-date-token-edge" }),
                );
              }
            });

            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});

// ---------------------------------------------------------------------------
// Task checkbox shortcut
// ---------------------------------------------------------------------------

/**
 * Markdown-style checkbox: typing `[] `, `[ ] ` or `[x] ` (optionally prefixed
 * with `- `/`* `) at the start of a paragraph turns the block into a task
 * (one `taskLine` per block, matching the slash `/todo` command). Keyboard-only
 * checklist creation — no list node exists in this schema.
 */
type BlockStartTrigger = {
  /** The block's own content line node (paragraph/heading/…). */
  node: PMNode;
  contentPos: number;
  blockPos: number;
  block: PMNode;
};

/**
 * If `range` starts a block's own content line — the line node sits directly in
 * a `block` and the trigger is at the line's very start — return its positions;
 * else null. Shared by the block input-rule shortcuts, which add their own
 * node-type check (paragraph, heading, …).
 */
function blockStartTrigger(
  state: EditorState,
  range: { from: number; to: number },
): BlockStartTrigger | null {
  const $from = state.selection.$from;
  const depth = $from.depth;
  const blockDepth = depth - 1;
  if (blockDepth < 0) return null;
  const block = $from.node(blockDepth);
  if (block?.type.name !== BLOCK_NODE_TYPE) return null;
  const contentPos = $from.before(depth);
  // The trigger must sit at the very start of the block's content line.
  if (range.from !== contentPos + 1) return null;
  return { node: $from.node(depth), contentPos, blockPos: $from.before(blockDepth), block };
}

export const TaskShortcut = Extension.create({
  name: "taskShortcut",

  addInputRules() {
    return [
      new InputRule({
        find: /^(?:[-*]\s)?\[( |x|X)?\]\s$/,
        handler: ({ state, range, match }) => {
          const trigger = blockStartTrigger(state, range);
          if (!trigger || trigger.node.type.name !== "paragraph") return;
          const taskType = state.schema.nodes[TASK_LINE_NODE];
          if (!taskType) return;

          const { contentPos, blockPos } = trigger;
          const checked = /x/i.test(match[1] ?? "");
          const { tr } = state;
          tr.delete(range.from, range.to);
          tr.setNodeMarkup(contentPos, taskType, { checked });
          tr.setNodeAttribute(blockPos, "blockType", TASK_BLOCK_TYPE);
          tr.setSelection(TextSelection.near(tr.doc.resolve(contentPos + 1)));
        },
      }),
    ];
  },
});

// ---------------------------------------------------------------------------
// Markdown link extension
// ---------------------------------------------------------------------------

export const MarkdownLink = Link.extend({
  addInputRules() {
    // Custom (not markInputRule): markInputRule keeps the LAST capture group as
    // the retained text, which here is the URL — so `[label](url)` would drop
    // "label" and show the url linked to itself. Insert the label instead and
    // mark it with the href.
    const linkType = this.type;
    return [
      new InputRule({
        find: markdownLinkInputRegex,
        handler: ({ state, range, match }) => {
          const label = match[1];
          const href = match[2];
          if (!label || !href) return;
          // The regex's `(?:^|\s)` prefix may capture a leading space — keep it.
          const lead = match[0].startsWith("[") ? "" : match[0][0];
          const linkStart = range.from + lead.length;
          const { tr } = state;
          tr.insertText(lead + label, range.from, range.to);
          tr.addMark(linkStart, linkStart + label.length, linkType.create({ href }));
          tr.removeStoredMark(linkType);
        },
      }),
    ];
  },

  addPasteRules() {
    return [
      markPasteRule({
        find: markdownLinkPasteRegex,
        type: this.type,
        getAttributes: (match) => ({ href: match[2] }),
      }),
    ];
  },
}).configure({
  autolink: true,
  linkOnPaste: true,
  openOnClick: false,
  HTMLAttributes: {
    rel: "noopener noreferrer nofollow",
    target: "_blank",
  },
});

// ---------------------------------------------------------------------------
// Block-level atom shortcuts (divider, image)
// ---------------------------------------------------------------------------

/**
 * Replace the current (whole) paragraph with a block-level atom node
 * (horizontalRule / image) and append a fresh empty paragraph block after, so
 * the caret keeps flowing. No-op unless the trigger is the paragraph's entire
 * text at the very start of its block.
 */
function convertBlockToAtom(
  state: EditorState,
  range: { from: number; to: number },
  makeAtom: (schema: Schema) => PMNode,
): void {
  const { schema } = state;
  // Trigger must start the block; the caret sits at the end of the marker, so
  // the whole line is just the marker (its typed last char isn't in the doc yet).
  const trigger = blockStartTrigger(state, range);
  if (!trigger || trigger.node.type.name !== "paragraph") return;
  const { node: para, contentPos, blockPos, block: blockNode } = trigger;
  const afterBlock = blockPos + blockNode.nodeSize;

  const { tr } = state;
  tr.replaceWith(contentPos, contentPos + para.nodeSize, makeAtom(schema));
  const emptyBlock = schema.nodes[BLOCK_NODE_TYPE].create(
    { blockId: null, blockType: DEFAULT_BLOCK_TYPE },
    schema.nodes.paragraph.create(),
  );
  const insertPos = tr.mapping.map(afterBlock);
  tr.insert(insertPos, emptyBlock);
  tr.setSelection(TextSelection.near(tr.doc.resolve(insertPos + 2)));
}

const markdownImageRegex = /^!\[([^\]]*)\]\(([^)]+)\)$/;

/** Divider: `---` / `***` / `___` on its own line → a horizontalRule block. */
export const NotesHorizontalRule = HorizontalRule.extend({
  addInputRules() {
    return [
      new InputRule({
        find: /^(?:---|\*\*\*|___)$/,
        handler: ({ state, range }) => {
          convertBlockToAtom(state, range, (schema) => schema.nodes.horizontalRule.create());
        },
      }),
    ];
  },
});

/**
 * Image: `![alt](url)` on its own line → an image block.
 *
 * `attachmentId` points at the stored file for images held in the app's own
 * storage (pasted, dropped, picked, or a URL the adopt pass pulled in); `src`
 * carries the plain URL for images not yet adopted. `NoteImageView` (attached in
 * the editor's extension list) resolves whichever is set — a blob URL must never
 * reach the persisted attrs.
 */
export const NotesImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      attachmentId: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-attachment-id"),
        renderHTML: (attributes) =>
          attributes.attachmentId ? { "data-attachment-id": attributes.attachmentId } : {},
      },
    };
  },

  addInputRules() {
    return [
      new InputRule({
        find: markdownImageRegex,
        handler: ({ state, range, match }) => {
          const src = match[2];
          if (!src) return;
          const alt = match[1] || null;
          convertBlockToAtom(state, range, (schema) => schema.nodes.image.create({ src, alt }));
        },
      }),
    ];
  },
});

// ---------------------------------------------------------------------------
// Block color shortcut  —  !<color> / !none
// ---------------------------------------------------------------------------

const blockColorRegex = new RegExp(`^!(${Object.keys(BLOCK_COLORS).join("|")}|none|nocolor)\\s$`, "i");

/**
 * Typed block-color trigger (no markdown standard): `!blue `, `!none `, … at the
 * start of a paragraph/heading sets or clears its `BlockColor` background.
 * Restricted to known color keywords, so `!important ` stays plain text; can't
 * collide with the image rule (which needs `![`).
 */
export const BlockColorShortcut = Extension.create({
  name: "blockColorShortcut",

  addInputRules() {
    return [
      new InputRule({
        find: blockColorRegex,
        handler: ({ state, range, match }) => {
          const trigger = blockStartTrigger(state, range);
          if (!trigger || (trigger.node.type.name !== "paragraph" && trigger.node.type.name !== "heading")) return;
          const { node, contentPos } = trigger;

          const key = match[1].toLowerCase();
          const color = key === "none" || key === "nocolor" ? null : key;
          const { tr } = state;
          tr.delete(range.from, range.to);
          tr.setNodeMarkup(contentPos, undefined, { ...node.attrs, color });
          tr.setSelection(TextSelection.near(tr.doc.resolve(contentPos + 1)));
        },
      }),
    ];
  },
});

// ---------------------------------------------------------------------------
// Arrow replacement
// ---------------------------------------------------------------------------

export const NotesArrowReplacement = Extension.create({
  name: "notesArrowReplacement",

  addInputRules() {
    return [
      new InputRule({
        find: /-->$/,
        handler: ({ chain, range }) => {
          chain().insertContentAt(range, "→").run();
        },
      }),
      new InputRule({
        find: /<--$/,
        handler: ({ chain, range }) => {
          chain().insertContentAt(range, "←").run();
        },
      }),
    ];
  },
});
