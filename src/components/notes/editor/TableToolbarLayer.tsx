"use client";

/**
 * Shared table controls for the single-document editor. When the selection is
 * inside a table, a floating "Table options" button appears pinned to the
 * current row; its menu adds a row or column on either side,
 * or deletes one, or the table.
 *
 * One instance for the whole editor (like BlockMenuLayer), positioned within
 * the editor surface container passed via `containerRef`.
 */

import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { CellSelection, findCellPos } from "prosemirror-tables";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Columns3, Rows3, Table2, Trash2 } from "lucide-react";

import { AnchoredMenu, EDITOR_MENU_ACTION, EDITOR_MENU_DELETE, EDITOR_MENU_HEADING, EDITOR_MENU_LINE, type MenuAnchor } from "./menu-position";

type ToolbarState = { visible: boolean; canAddRowAbove: boolean; canDeleteColumn: boolean; canDeleteRow: boolean };

const MENU_WIDTH = 288;

type ToolbarPosition = { top: number; right: number };

const HIDDEN: ToolbarState = { visible: false, canAddRowAbove: false, canDeleteColumn: false, canDeleteRow: false };

function getToolbarState(editor: Editor): ToolbarState {
  if (!editor.isEditable || !editor.isActive("table")) return HIDDEN;
  const canDeleteColumn = editor.can().deleteColumn();
  const canDeleteRow = editor.can().deleteRow();
  return {
    visible: editor.isFocused,
    // Nothing goes over the header row.
    canAddRowAbove: !editor.isActive("tableHeader"),
    canDeleteColumn,
    canDeleteRow,
  };
}

function getToolbarPosition(editor: Editor, container: HTMLElement | null): ToolbarPosition | null {
  if (!container || !editor.isActive("table")) return null;

  // domAtPos resolves ANY position (including an in-text cursor) to a DOM node;
  // nodeDOM only works at node boundaries, so it returns null for a cell cursor.
  const { node } = editor.view.domAtPos(editor.state.selection.from);
  const element = node instanceof HTMLElement ? node : node.parentElement;
  const rowElement = element?.closest("tr");
  if (!(rowElement instanceof HTMLElement)) return null;

  const containerRect = container.getBoundingClientRect();
  const rowRect = rowElement.getBoundingClientRect();
  return {
    top: rowRect.top - containerRect.top + rowRect.height / 2,
    // Inside the border, in the room the last column keeps for it (globals.css).
    right: Math.max(containerRect.right - rowRect.right, 0) + 4,
  };
}

function getFocusedCellPos(editor: Editor): number | null {
  if (!editor.isActive("table")) return null;
  const { doc, selection } = editor.state;
  if (selection instanceof CellSelection) return selection.$headCell.pos;
  try {
    return findCellPos(doc, selection.head)?.pos ?? null;
  } catch {
    return null;
  }
}

function runAtFocusedCell(editor: Editor, cellPos: number | null, action: () => boolean) {
  const pos = cellPos ?? getFocusedCellPos(editor);
  if (pos !== null) {
    // Put a text cursor in the target cell so prosemirror-tables commands
    // operate on the right column/row.
    const $cell = editor.state.doc.resolve(pos);
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near($cell)));
    editor.view.focus();
  } else {
    editor.commands.focus();
  }
  return action();
}

export function TableToolbarLayer({
  editor,
  containerRef,
}: {
  editor: Editor | null;
  containerRef: RefObject<HTMLElement | null>;
}) {
  const [state, setState] = useState<ToolbarState>(HIDDEN);
  const [position, setPosition] = useState<ToolbarPosition | null>(null);
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const menuOpen = anchor !== null;

  const menuOpenRef = useRef(false);
  useEffect(() => {
    menuOpenRef.current = menuOpen;
  }, [menuOpen]);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const focusedCellPosRef = useRef<number | null>(null);

  useEffect(() => {
    if (!editor) return;
    const update = () => {
      if (editor.isFocused && editor.isActive("table")) {
        focusedCellPosRef.current = getFocusedCellPos(editor);
      }
      setState(getToolbarState(editor));
      // Keep the toolbar pinned to the trigger row while its menu is open.
      if (menuOpenRef.current) return;
      const next = getToolbarPosition(editor, containerRef.current);
      if (next) setPosition(next);
    };
    editor.on("transaction", update);
    editor.on("focus", update);
    editor.on("blur", update);
    return () => {
      editor.off("transaction", update);
      editor.off("focus", update);
      editor.off("blur", update);
    };
  }, [editor, containerRef]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setAnchor(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setAnchor(null);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  if (!editor || position === null || (!state.visible && !menuOpen)) return null;

  const act = (action: () => boolean) => {
    runAtFocusedCell(editor, focusedCellPosRef.current, action);
    setAnchor(null);
  };

  const item = (Icon: typeof ArrowUp, label: string, action: () => boolean, disabled = false) => (
    <button type="button" role="menuitem" disabled={disabled} className={EDITOR_MENU_ACTION} onClick={() => act(action)}>
      <Icon className="text-muted-foreground" aria-hidden />
      {label}
    </button>
  );

  return (
    <>
    <div
      className={`absolute z-10 -translate-y-1/2 transition-opacity duration-150 ${
        menuOpen
          ? "pointer-events-auto opacity-100"
          : "pointer-events-none opacity-0 group-focus-within/note-editor:pointer-events-auto group-focus-within/note-editor:opacity-100 md:group-hover/note-editor:pointer-events-auto md:group-hover/note-editor:opacity-100"
      }`}
      style={{ top: `${position.top}px`, right: `${position.right}px` }}
    >
      <div className="relative">
        <button
          ref={triggerRef}
          type="button"
          title="Table options"
          aria-label="Table options"
          aria-expanded={menuOpen}
          className="relative inline-flex size-7 items-center justify-center rounded-full bg-muted text-muted-foreground transition-colors max-sm:after:absolute max-sm:after:-inset-2 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          onMouseDown={(event) => {
            focusedCellPosRef.current = getFocusedCellPos(editor);
            event.preventDefault();
            event.stopPropagation();
          }}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            const { right, top, bottom } = event.currentTarget.getBoundingClientRect();
            setAnchor(menuOpen ? null : { left: right - MENU_WIDTH, top, bottom });
          }}
        >
          <Table2 className="size-4" aria-hidden />
        </button>
      </div>
    </div>
    {anchor ? (
      <AnchoredMenu
        anchor={anchor}
        innerRef={panelRef}
        mayCover
        role="menu"
        aria-label="Table"
        className="z-50"
        style={{ width: MENU_WIDTH }}
        onMouseDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <p className={EDITOR_MENU_HEADING}>Add</p>
        <div className="grid grid-cols-2">
          {item(ArrowUp, "Row above", () => editor.commands.addRowBefore(), !state.canAddRowAbove)}
          {item(ArrowDown, "Row below", () => editor.commands.addRowAfter())}
          {item(ArrowLeft, "Column left", () => editor.commands.addColumnBefore())}
          {item(ArrowRight, "Column right", () => editor.commands.addColumnAfter())}
        </div>
        <div className={EDITOR_MENU_LINE} />
        <p className={EDITOR_MENU_HEADING}>Delete</p>
        <div className="grid grid-cols-2">
          {item(Rows3, "This row", () => editor.commands.deleteRow(), !state.canDeleteRow)}
          {item(Columns3, "This column", () => editor.commands.deleteColumn(), !state.canDeleteColumn)}
        </div>
        <button type="button" role="menuitem" className={EDITOR_MENU_DELETE} onClick={() => act(() => editor.commands.deleteTable())}>
          <Trash2 aria-hidden />
          Whole table
        </button>
      </AnchoredMenu>
    ) : null}
    </>
  );
}
