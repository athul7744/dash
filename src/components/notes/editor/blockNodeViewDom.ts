/**
 * Plain-DOM NodeView for the `block` wrapper.
 *
 * A React NodeView per block is far too heavy at scale (100+ blocks = seconds
 * of mount time). This builds each block's chrome with raw DOM instead — a
 * hover-reveal grip button + the content hole — which is cheap. Clicking the
 * grip dispatches a DOM event that a single shared React menu (BlockMenuLayer)
 * listens for, so there's exactly one menu instance for the whole editor.
 *
 * Block color and heading-sticky styling are applied from the block's first
 * content node and kept in sync via `update()`.
 */

import type { Node as PMNode } from "@tiptap/pm/model";
import type { NodeViewRendererProps } from "@tiptap/core";
import type { Decoration } from "@tiptap/pm/view";

import { addLine } from "@/lib/notes/editor/block-commands";
import { toggleFold } from "@/lib/notes/editor/folding";

export const BLOCK_MENU_EVENT = "note-block-menu";

export interface BlockMenuEventDetail {
  pos: number;
  x: number;
  /** Grip top (viewport coords) — menu anchors above this. */
  y: number;
  /** Grip bottom (viewport coords) — menu anchors below this when flipped. */
  bottom: number;
}

const GRIP_SVG =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<circle cx="9" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="18" r="1"/>' +
  '<circle cx="15" cy="6" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="18" r="1"/></svg>';

const ADD_SVG =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

/** What the space around a block goes by (`globals.css`). A colored line is a box like the rest. */
export function blockKind(first: PMNode | null): "text" | "heading" | "todo" | "rule" | "box" {
  if (first?.type.name === "horizontalRule") return "rule";
  if (first?.attrs.color) return "box";
  if (first?.type.name === "paragraph") return "text";
  if (first?.type.name === "heading") return "heading";
  return first?.type.name === "taskLine" ? "todo" : "box";
}

function applyBlockStyles(dom: HTMLElement, node: PMNode) {
  const first = node.firstChild;
  const color = first?.attrs?.color as string | undefined;

  // Reset our managed classes, then re-apply.
  dom.classList.forEach((c) => {
    if (c.startsWith("block-color-")) dom.classList.remove(c);
  });
  if (color) dom.classList.add(`block-color-${color}`);

  dom.dataset.kind = blockKind(first);

  // Lets the outline find a heading in the page without asking the editor.
  dom.dataset.blockId = (node.attrs.blockId as string | null) ?? "";
}

export function createBlockNodeView(props: NodeViewRendererProps) {
  const { editor, getPos } = props;
  let node = props.node;

  const dom = document.createElement("div");
  dom.className = "note-block";

  const grip = document.createElement("button");
  grip.type = "button";
  grip.className = "note-block-grip";
  grip.setAttribute("contenteditable", "false");
  grip.setAttribute("aria-label", "Block menu");
  grip.innerHTML = GRIP_SVG;
  grip.addEventListener("mousedown", (event) => event.preventDefault()); // keep editor selection
  grip.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const pos = typeof getPos === "function" ? getPos() : null;
    if (pos == null) return;
    const rect = grip.getBoundingClientRect();
    editor.view.dom.dispatchEvent(
      new CustomEvent<BlockMenuEventDetail>(BLOCK_MENU_EVENT, {
        detail: { pos, x: rect.left, y: rect.top, bottom: rect.bottom },
        bubbles: true,
      }),
    );
  });

  // Shown on a block that isn't a line of text, where Enter adds no line beside it (`globals.css`).
  const adds = (["above", "below"] as const).map((side) => {
    const add = document.createElement("button");
    add.type = "button";
    add.className = `note-block-add note-block-add-${side} note-edit-only not-in-picture`;
    add.setAttribute("contenteditable", "false");
    add.setAttribute("aria-label", `Add a line ${side}`);
    add.title = `Add a line ${side}`;
    add.tabIndex = -1; // The block menu has the same, for the keyboard.
    add.innerHTML = ADD_SVG;
    add.addEventListener("mousedown", (event) => event.preventDefault());
    add.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const pos = typeof getPos === "function" ? getPos() : null;
      if (pos == null) return;
      addLine(pos, side)(editor.view.state, editor.view.dispatch);
      editor.view.focus();
    });
    return add;
  });

  // Shown only where there is something to fold (`folding.ts` marks those blocks).
  const fold = document.createElement("button");
  fold.type = "button";
  fold.className = "note-fold not-in-picture";
  const mark = document.createElement("span");
  mark.className = "note-fold-mark";
  const count = document.createElement("span");
  count.className = "note-fold-count";
  fold.append(mark, count);
  fold.setAttribute("contenteditable", "false");
  fold.addEventListener("mousedown", (event) => event.preventDefault());
  fold.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const pos = typeof getPos === "function" ? getPos() : null;
    if (pos != null) toggleFold(editor.view, pos);
  });
  const applyFold = (decorations: readonly Decoration[]) => {
    const hidden = decorations.reduce((most, { spec }) => Math.max(most, spec.isFolded === true ? Number(spec.count) : 0), 0);
    const isFolded = hidden > 0;
    count.textContent = isFolded ? `${hidden} ${hidden === 1 ? "line" : "lines"} hidden` : "";
    fold.setAttribute("aria-expanded", String(!isFolded));
    fold.setAttribute("aria-label", isFolded ? "Show what is under this" : "Hide what is under this");
  };

  const contentDOM = document.createElement("div");
  contentDOM.className = "note-block-content";

  dom.append(grip, contentDOM, fold, ...adds);
  applyBlockStyles(dom, node);
  applyFold(props.decorations);

  return {
    dom,
    contentDOM,
    update(updated: PMNode, decorations: readonly Decoration[]) {
      if (updated.type.name !== node.type.name) return false;
      node = updated;
      applyBlockStyles(dom, updated);
      applyFold(decorations);
      return true;
    },
    // The buttons aren't ProseMirror-managed content.
    ignoreMutation(mutation: MutationRecord | { type: string; target: Node }) {
      return grip.contains(mutation.target as Node) || fold.contains(mutation.target as Node) || adds.some((add) => add.contains(mutation.target as Node));
    },
  };
}
