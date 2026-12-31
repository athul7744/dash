/// <reference types="vitest/globals" />

/** The bar by a link, a link card's menu, and what a finger on a card does to the keyboard. */

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EditorContent } from "@tiptap/react";
import { useEffect, useRef } from "react";
import type { Editor } from "@tiptap/core";

import { LinkMenuLayer } from "@/components/notes/editor/LinkMenuLayer";
import { useSingleBlockEditor } from "@/components/notes/editor/useSingleBlockEditor";
import { ToastProvider } from "@/components/toast/ToastProvider";
import { buildNoteEditorExtensions } from "@/lib/notes/editor/extensions";
import { serializeNoteDocument } from "@/lib/notes/notes-content";

vi.mock("@/lib/powersync/db", () => ({ db: { execute: vi.fn(), writeTransaction: vi.fn(), getAll: vi.fn(async () => []) } }));

const forNote = vi.hoisted(() => vi.fn());
vi.mock("@/lib/bookmarks/fetch-metadata", () => ({ bookmarkForNote: forNote }));

let editor: Editor;
const hold = (made: Editor | null) => { editor = made!; };
const blocks = [
  { id: "b1", parent_block_id: null, sort_rank: "a0", type: "text", content: serializeNoteDocument({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "See " }, { type: "text", text: "the docs", marks: [{ type: "link", attrs: { href: "https://example.com/docs" } }] }, { type: "text", text: " first" }] }] }) },
  { id: "b2", parent_block_id: null, sort_rank: "a1", type: "text", content: serializeNoteDocument({ type: "doc", content: [{ type: "linkEmbed", attrs: { url: "https://example.org", title: "A page", host: "example.org" } }] }) },
] as never;

function Note() {
  const ref = useRef<HTMLDivElement | null>(null);
  const made = useSingleBlockEditor({ pageId: "p1", blocks, extensions: buildNoteEditorExtensions() });
  useEffect(() => hold(made), [made]);
  return (
    <div ref={ref}>
      <EditorContent editor={made} />
      <LinkMenuLayer editor={made} containerRef={ref} />
    </div>
  );
}

const setUp = async (coarse = true) => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: coarse && query === "(pointer: coarse)", addEventListener: () => {}, removeEventListener: () => {} }));
  render(<ToastProvider><Note /></ToastProvider>);
  await screen.findByRole("link", { name: "A page" });
};
const tap = (element: Element) => {
  const down = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
  Object.assign(down, { pointerType: "touch" });
  act(() => void element.dispatchEvent(down));
  const free = fireEvent.mouseDown(element);
  fireEvent.mouseUp(element);
  fireEvent.click(element);
  return { isPrevented: !free };
};
const link = () => screen.getByText("the docs").closest("a")!;

beforeEach(() => {
  Range.prototype.getClientRects ??= () => [] as never;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("opens on a tap without taking the focus, and changes both the words and the address", async () => {
  await setUp();
  expect(tap(link()).isPrevented).toBe(true);
  expect(editor.view.hasFocus()).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Edit link" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Text" }), { target: { value: "the guide" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Web address" }), { target: { value: "example.com/guide" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(editor.view.dom.textContent).toContain("See the guide first");
  await waitFor(() => expect(screen.getByText("the guide").closest("a")!.getAttribute("href")).toBe("https://example.com/guide"));
  expect(screen.queryByRole("button", { name: "Edit link" })).toBeNull();
});

it("takes the link off and leaves its words", async () => {
  await setUp();
  tap(link());
  fireEvent.click(screen.getByRole("button", { name: "Remove link" }));
  expect(screen.queryByText("the docs")).toBeNull();
  expect(editor.view.dom.textContent).toContain("See the docs first");
});

it("offers only open and copy in a read-only note", async () => {
  await setUp();
  act(() => editor.setEditable(false, false));
  tap(link());
  expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Edit link" })).toBeNull();
});

it("never brings up the keyboard for a finger on a card, on a control or beside one", async () => {
  await setUp();
  const card = screen.getByRole("link", { name: "A page" }).closest(".note-link-embed")!;
  expect(tap(card.querySelector("svg")!).isPrevented).toBe(true);
  expect(editor.view.hasFocus()).toBe(false);
  // The icon in a button is no button itself: this is what used to select the card.
  tap(card.querySelector("button svg")!);
  expect(editor.view.hasFocus()).toBe(false);
  expect(card.classList.contains("ProseMirror-selectednode")).toBe(false);
});

it("makes a card a bookmark from its menu", async () => {
  await setUp();
  forNote.mockResolvedValue({ id: "bm1", title: "A page", url: "https://example.org" });
  fireEvent.click(screen.getByRole("button", { name: "Link actions" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Make it a bookmark" }));
  await waitFor(() => expect(editor.state.doc.lastChild!.firstChild!.type.name).toBe("bookmarkEmbed"));
  expect(editor.state.doc.lastChild!.firstChild!.attrs).toEqual({ id: "bm1", label: "A page", url: "https://example.org" });
});

it("edits a card from its menu", async () => {
  await setUp();
  fireEvent.click(screen.getByRole("button", { name: "Link actions" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Title" }), { target: { value: "Renamed" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByRole("link", { name: "Renamed" })).toBeTruthy();
});
