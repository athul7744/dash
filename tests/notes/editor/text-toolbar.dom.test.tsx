/// <reference types="vitest/globals" />

/** The bar over words selected with the mouse: when it opens and closes, and what its buttons do. */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TextSelection } from "@tiptap/pm/state";
import { EditorContent } from "@tiptap/react";
import { useEffect, useRef } from "react";
import type { Editor } from "@tiptap/core";

import { TextToolbarLayer } from "@/components/notes/editor/TextToolbarLayer";
import { useSingleBlockEditor } from "@/components/notes/editor/useSingleBlockEditor";
import { ToastProvider } from "@/components/toast/ToastProvider";
import { buildNoteEditorExtensions } from "@/lib/notes/editor/extensions";
import { serializeNoteDocument } from "@/lib/notes/notes-content";

vi.mock("@/lib/powersync/db", () => ({ db: { execute: vi.fn(), writeTransaction: vi.fn(), getAll: vi.fn(async () => []) } }));

let editor: Editor;
const hold = (made: Editor | null) => { editor = made!; };
const row = (id: string, rank: string, node: unknown) => ({ id, parent_block_id: null, sort_rank: rank, type: "text", content: serializeNoteDocument({ type: "doc", content: [node] } as never) });
const blocks = [
  row("b1", "a0", { type: "paragraph", content: [{ type: "text", text: "Pack the red torch" }] }),
  row("b2", "a1", { type: "codeBlock", content: [{ type: "text", text: "const night = true" }] }),
] as never;

function Note() {
  const ref = useRef<HTMLDivElement | null>(null);
  const made = useSingleBlockEditor({ pageId: "p1", blocks, extensions: buildNoteEditorExtensions() });
  useEffect(() => hold(made), [made]);
  return (
    <div ref={ref}>
      <EditorContent editor={made} />
      <TextToolbarLayer editor={made} containerRef={ref} />
    </div>
  );
}

const pointer = (type: string, target: EventTarget, pointerType: string) => act(() => void target.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, button: 0 }), { pointerType })));
/** Drags over `words`, letting go outside the text. */
function select(words: string, pointerType = "mouse") {
  pointer("pointerdown", editor.view.dom, pointerType);
  act(() => {
    editor.state.doc.descendants((node, pos) => {
      const at = node.text?.indexOf(words) ?? -1;
      if (at >= 0) editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos + at, pos + at + words.length)));
    });
  });
  pointer("pointerup", document.body, pointerType);
  act(() => void vi.advanceTimersByTime(200));
}
const bar = () => screen.queryByRole("toolbar", { name: "Format text" });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const first = () => editor.state.doc.firstChild!.firstChild!;
const marks = () => first().child(1).marks.map((mark) => mark.type.name);

beforeEach(() => {
  vi.useFakeTimers();
  Range.prototype.getClientRects = () => [new DOMRect()] as never;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  render(<ToastProvider><Note /></ToastProvider>);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("opens for the mouse, not for a finger, in code or in a read-only note", () => {
  select("red", "touch");
  expect(bar()).toBeNull();
  select("night");
  expect(bar()).toBeNull();
  select("red");
  expect(bar()).not.toBeNull();
  act(() => editor.setEditable(false, false));
  select("red");
  expect(bar()).toBeNull();
});

it("stays open from one look to the next, and shows which are on", () => {
  select("red");
  press("Bold");
  press("Italic");
  expect(marks()).toEqual(["bold", "italic"]);
  expect(screen.getByRole("button", { name: "Bold" }).getAttribute("aria-pressed")).toBe("true");
  press("Clear formatting");
  expect(first().childCount).toBe(1);
});

it("links the words, and keeps the link when their look is cleared", () => {
  select("red");
  press("Link to a web page");
  fireEvent.change(screen.getByRole("textbox", { name: "Web address" }), { target: { value: "example.com" } });
  press("Save");
  press("Bold");
  press("Clear formatting");
  expect(marks()).toEqual(["link"]);
  expect(first().child(1).marks[0].attrs.href).toBe("https://example.com");
  press("Link to a web page");
  fireEvent.change(screen.getByRole("textbox", { name: "Web address" }), { target: { value: "" } });
  press("Save");
  expect(first().childCount).toBe(1);
});

it("turns the line into a heading, a checkbox and back", () => {
  select("red");
  press("Heading 2");
  expect(first().type.name).toBe("heading");
  expect(first().attrs.level).toBe(2);
  press("Checkbox");
  expect(first().type.name).toBe("taskLine");
  expect(editor.state.doc.firstChild!.attrs.blockType).toBe("task");
  press("Heading 1");
  expect(editor.state.doc.firstChild!.attrs.blockType).toBe("text");
  press("Text");
  expect(first().type.name).toBe("paragraph");
  expect(first().textContent).toBe("Pack the red torch");
});

it("closes on Escape, on a press elsewhere, and once the words are typed over", () => {
  select("red");
  fireEvent.keyDown(window, { key: "Escape" });
  expect(bar()).toBeNull();
  select("red");
  pointer("pointerdown", document.body, "mouse");
  expect(bar()).toBeNull();
  select("red");
  act(() => editor.view.dispatch(editor.state.tr.insertText("blue")));
  expect(bar()).toBeNull();
});
