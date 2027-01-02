/// <reference types="vitest/globals" />

/** The block menu's one Style entry: colours, callouts and None together. */

import { act, fireEvent, render, screen } from "@testing-library/react";
import { Editor } from "@tiptap/core";

import { BLOCK_MENU_EVENT } from "@/components/notes/editor/blockNodeViewDom";
import { LastLine } from "@/components/notes/editor/LastLine";
import { BlockMenuLayer } from "@/components/notes/editor/BlockMenuLayer";
import { assembleDoc } from "@/lib/notes/editor/block-document";
import { buildNoteEditorExtensions } from "@/lib/notes/editor/extensions";
import { serializeNoteDocument } from "@/lib/notes/notes-content";

vi.mock("@/lib/powersync/db", () => ({ db: { execute: vi.fn(), writeTransaction: vi.fn() } }));

function setUp(line: object, type = "text") {
  const element = document.createElement("div");
  document.body.append(element);
  const content = serializeNoteDocument({ type: "doc", content: [line] });
  const editor = new Editor({ element, extensions: buildNoteEditorExtensions(), content: assembleDoc([{ id: "b1", parent_block_id: null, sort_rank: "a0", type, content }]) as never });
  render(<BlockMenuLayer editor={editor} />);
  const openStyle = () => {
    act(() => void editor.view.dom.dispatchEvent(new CustomEvent(BLOCK_MENU_EVENT, { detail: { pos: 0, x: 10, y: 10, bottom: 30 } })));
    fireEvent.click(screen.getByRole("menuitem", { name: /^Style/ }));
  };
  const checked = () => screen.getAllByRole("menuitemradio").filter((item) => item.getAttribute("aria-checked") === "true").map((item) => item.getAttribute("aria-label") ?? item.textContent);
  const pick = (name: string) => fireEvent.click(screen.getByRole("menuitemradio", { name }));
  return { editor, openStyle, checked, pick };
}

it("shows what the block has, and swaps a colour for a callout and back", () => {
  const { editor, openStyle, checked, pick } = setUp({ type: "paragraph", content: [{ type: "text", text: "Mind the gap" }] });
  openStyle();
  expect(checked()).toEqual(["None"]);
  pick("Warning");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(editor.view.dom.querySelector('[data-callout="warning"]')?.textContent).toBe("Mind the gap");

  openStyle();
  expect(checked()).toEqual(["Warning"]);
  pick("Blue");
  expect(editor.view.dom.querySelector("[data-callout]")).toBeNull();
  expect(editor.view.dom.querySelector(".block-color-blue")?.textContent).toContain("Mind the gap");

  openStyle();
  expect(checked()).toEqual(["Blue"]);
  pick("None");
  expect(editor.view.dom.querySelector('[class*="block-color-"]')).toBeNull();
});

it("offers a to-do the colours only", () => {
  const { openStyle } = setUp({ type: "taskLine", attrs: { checked: false }, content: [{ type: "text", text: "Pack" }] }, "task");
  openStyle();
  expect(screen.getByRole("menuitemradio", { name: "Blue" })).toBeTruthy();
  expect(screen.queryByRole("menuitemradio", { name: "Tip" })).toBeNull();
});

it("closes when the note changes under it, so it never acts on another block", () => {
  const element = document.createElement("div");
  document.body.append(element);
  const row = (id: string, rank: string) => ({ id, parent_block_id: null, sort_rank: rank, type: "text", content: serializeNoteDocument({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: id }] }] }) });
  const editor = new Editor({ element, extensions: buildNoteEditorExtensions(), content: assembleDoc([row("b1", "a0"), row("b2", "a1"), row("b3", "a2")]) as never });
  render(<BlockMenuLayer editor={editor} />);
  const second = editor.state.doc.firstChild!.nodeSize;
  act(() => void editor.view.dom.dispatchEvent(new CustomEvent(BLOCK_MENU_EVENT, { detail: { pos: second, x: 10, y: 10, bottom: 30 } })));
  expect(screen.getByRole("menuitem", { name: "Delete" })).toBeTruthy();
  // The first block goes, as from another device: the third now stands where the second did.
  act(() => editor.view.dispatch(editor.state.tr.delete(0, second)));
  expect(screen.queryByRole("menu")).toBeNull();
  expect(editor.getText()).toContain("b3");
});

it("adds a line above the block, closes, and is ready to type", () => {
  const { editor } = setUp({ type: "paragraph", content: [{ type: "text", text: "First" }] });
  act(() => void editor.view.dom.dispatchEvent(new CustomEvent(BLOCK_MENU_EVENT, { detail: { pos: 0, x: 10, y: 10, bottom: 30 } })));
  fireEvent.click(screen.getByRole("menuitem", { name: "Add above" }));
  expect(screen.queryByRole("menu")).toBeNull();
  expect(editor.view.hasFocus()).toBe(true);
  editor.view.dispatch(editor.state.tr.insertText("Before"));
  expect(editor.state.doc.children.map((block) => block.textContent)).toEqual(["Before", "First"]);
});

it("offers a line under a note that ends in code, until there is one", () => {
  const { editor } = setUp({ type: "codeBlock", content: [{ type: "text", text: "a" }] });
  render(<LastLine editor={editor} />);
  act(() => fireEvent.click(screen.getByRole("button", { name: "Add a line" })));
  expect(editor.state.doc.childCount).toBe(2);
  expect(editor.view.hasFocus()).toBe(true);
  expect(screen.queryByRole("button", { name: "Add a line" })).toBeNull();
});
