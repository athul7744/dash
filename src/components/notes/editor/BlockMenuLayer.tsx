"use client";

/**
 * One shared block-menu instance for the whole editor. Each block's DOM grip
 * dispatches a BLOCK_MENU_EVENT; this listens, opens the menu at the grip, and
 * runs actions against the block at the reported position. Keeping a single
 * React menu (instead of one per block) is what keeps large pages fast.
 */

import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";

import { BlockContextMenuContent, BlockStyleMenu } from "@/components/notes/BlockContextMenu";
import {
  getMoveOptions,
  type BlockContextMenuActionId,
  type BlockContextMenuTextStyle,
} from "@/components/notes/block-context-menu-options";

import {
  addLine,
  moveBlockUp,
  moveBlockDown,
  indentBlock,
  outdentBlock,
  blockStyle,
  setBlockStyle,
  type BlockCommand,
  type BlockStyle,
} from "@/lib/notes/editor/block-commands";
import { BLOCK_MENU_EVENT, type BlockMenuEventDetail } from "./blockNodeViewDom";
import { AnchoredMenu, type MenuAnchor } from "./menu-position";

type MenuState = { pos: number; anchor: MenuAnchor; styling?: boolean } | null;

export function BlockMenuLayer({ editor }: { editor: Editor | null }) {
  const [menu, setMenu] = useState<MenuState>(null);

  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const onEvent = (event: Event) => {
      const detail = (event as CustomEvent<BlockMenuEventDetail>).detail;
      setMenu({ pos: detail.pos, anchor: { left: detail.x, top: detail.y, bottom: detail.bottom } });
    };
    dom.addEventListener(BLOCK_MENU_EVENT, onEvent);
    return () => dom.removeEventListener(BLOCK_MENU_EVENT, onEvent);
  }, [editor]);

  const isOpen = menu !== null;
  useEffect(() => {
    if (!editor || !isOpen) return;
    const shut = () => setMenu(null);
    const close = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-block-context-menu]") || target?.closest(".note-block-grip")) return;
      shut();
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && shut();
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", onKey);
    // Typing on, an undo or a change from another device moves the block: the place the menu holds is no longer it.
    editor.on("update", shut);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", onKey);
      editor.off("update", shut);
    };
  }, [editor, isOpen]);

  if (!editor || !menu) return null;

  const pos = menu.pos;
  const node = editor.state.doc.nodeAt(pos);
  if (!node || node.type.name !== "block") return null;

  const first = node.firstChild;
  const textStyle: BlockContextMenuTextStyle | null =
    first?.type.name === "heading" && typeof first.attrs.level === "number"
      ? (`heading-${first.attrs.level}` as BlockContextMenuTextStyle)
      : first?.type.name === "paragraph"
        ? "paragraph"
        : null;

  // Sibling context for enabling move/indent/outdent.
  const $inside = editor.state.doc.resolve(pos + 1);
  let depth = $inside.depth;
  while (depth >= 1 && $inside.node(depth).type.name !== "block") depth -= 1;
  const parent = depth >= 1 ? $inside.node(depth - 1) : null;
  const index = depth >= 1 ? $inside.index(depth - 1) : 0;
  const canMoveUp = Boolean(parent && index > 0 && parent.child(index - 1).type.name === "block");
  const canMoveDown = Boolean(parent && index + 1 < parent.childCount && parent.child(index + 1).type.name === "block");
  const canOutdent = Boolean(parent && parent.type.name === "block");

  const runOnBlock = (command: BlockCommand) => {
    // Place a cursor safely inside the block (pos+1 is a node boundary, not
    // inline content), then run the selection-based command.
    editor.commands.command(({ state, tr, dispatch }) => {
      if (dispatch) dispatch(tr.setSelection(TextSelection.near(state.doc.resolve(pos + 1))));
      return true;
    });
    editor.commands.command(({ state, dispatch }) => command(state, dispatch));
  };
  const setContentNode = (name: "paragraph" | "heading", level?: 1 | 2 | 3 | 4 | 5) => {
    // Change the first content node's type directly — no selection needed, and
    // paragraph⇄heading are inline-compatible so setNodeMarkup re-converts any
    // level reliably.
    const contentPos = pos + 1;
    editor.commands.command(({ state, tr, dispatch }) => {
      const contentNode = state.doc.nodeAt(contentPos);
      const type = state.schema.nodes[name];
      if (!contentNode || !type) return false;
      const attrs = name === "heading"
        ? { color: contentNode.attrs.color ?? null, level }
        : { color: contentNode.attrs.color ?? null };
      if (dispatch) dispatch(tr.setNodeMarkup(contentPos, type, attrs));
      return true;
    });
  };

  const handleAction = (actionId: BlockContextMenuActionId) => {
    if (actionId === "style") return setMenu({ ...menu, styling: true });
    setMenu(null);
    switch (actionId) {
      case "add-above":
      case "add-below":
        editor.commands.command(({ state, dispatch }) => addLine(pos, actionId === "add-above" ? "above" : "below")(state, dispatch));
        // In the same press, or a phone keeps its keyboard down.
        return editor.view.focus();
      case "move-up": return runOnBlock(moveBlockUp);
      case "move-down": return runOnBlock(moveBlockDown);
      case "indent": return runOnBlock(indentBlock);
      case "outdent": return runOnBlock(outdentBlock);
      case "delete":
        editor.commands.deleteRange({ from: pos, to: pos + node.nodeSize });
        return;
      default:
        return;
    }
  };

  const handleStyle = (style: BlockStyle | null) => {
    setMenu(null);
    editor.commands.command(({ state, dispatch }) => setBlockStyle(style, pos)(state, dispatch));
  };

  const handleTextStyle = (next: BlockContextMenuTextStyle) => {
    setMenu(null);
    if (next === textStyle) return;
    if (next === "paragraph") return setContentNode("paragraph");
    setContentNode("heading", Number(next.slice(-1)) as 1 | 2 | 3 | 4 | 5);
  };

  return (
    <AnchoredMenu anchor={menu.anchor} prefer="above" mayCover data-block-context-menu="true" className="z-50 w-max">
      {menu.styling ? (
        <BlockStyleMenu current={blockStyle(node)} canCallout={textStyle !== null || first?.type.name === "blockquote"} onSelect={handleStyle} />
      ) : (
        <BlockContextMenuContent
          textStyle={textStyle}
          style={blockStyle(node)}
          moves={getMoveOptions({ canMoveUp, canMoveDown, canIndent: canMoveUp, canOutdent })}
          onTextStyle={handleTextStyle}
          onAction={handleAction}
        />
      )}
    </AnchoredMenu>
  );
}
