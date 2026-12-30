/// <reference types="vitest/globals" />

/**
 * The open note's shell: it orders the page's blocks, builds the outline from
 * them, and runs the tool bar's actions on the live editor. The editor itself is
 * stubbed at `NotesEditorContent`; the tools get a real one from the test.
 */

import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Editor } from "@tiptap/core";

import type { NotePageShellHandle } from "@/components/notes/page/NotePageShell";
import type { NoteBlockRow, NotePageRow } from "@/hooks/use-notes";
import { assembleDoc } from "@/lib/notes/editor/block-document";
import { buildNoteEditorExtensions } from "@/lib/notes/editor/extensions";
import type { NoteText } from "@/lib/notes/note-text";
import { serializeNoteDocument } from "@/lib/notes/notes-content";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let mockPageData: { page: NotePageRow | null; blocks: NoteBlockRow[]; isLoading: boolean } = { page: null, blocks: [], isLoading: true };
let mockAttachmentsLoading = false;
const mockUpdateProperties = vi.hoisted(() => vi.fn());
const empty = { isLoading: false };

vi.mock("@/hooks/use-notes", () => ({
  LOCK_QUERY: "lock",
  preloadNote: async () => {},
  useNotePageWithBlocks: () => mockPageData,
  usePageAttachments: () => ({ attachments: [], isLoading: mockAttachmentsLoading }),
  useLinkedNoteReferences: () => ({ references: [], ...empty }),
  usePageTagMentions: () => ({ tags: [], ...empty }),
}));
vi.mock("@powersync/react", () => ({ useQuery: () => ({ data: [] }) }));
vi.mock("@/hooks/use-property-definitions", () => ({ usePropertyDefinitions: () => ({ definitions: [], isLoading: false }) }));
vi.mock("@/hooks/use-settled-timestamp", () => ({
  useSettledTimestamp: () => null,
}));
vi.mock("@/lib/notes/notes", () => ({
  deletePage: vi.fn(async () => undefined),
  updateNotePageProperties: mockUpdateProperties,
  updateNotePageCustomValue: vi.fn(),
  updatePageTitle: vi.fn(),
  normalizeNotePageTitle: (t: string) => t.trim(),
}));
vi.mock("@/lib/powersync/db", () => ({ db: { execute: vi.fn(async () => undefined) } }));
// Deleting a page raises an undo toast; the shell isn't rendered inside the provider here.
vi.mock("@/components/toast/ToastProvider", () => ({ useToast: () => ({ toast: vi.fn() }) }));

let liveEditor: Editor | null = null;
let typeTitle: (value: string) => void = () => undefined;
vi.mock("@/components/notes/page/NotesEditorContent", () => ({
  NotesEditorContent: ({ foot, isReadOnly, text, onSingleEditorChange, onTitleChange }: { foot: React.ReactNode; isReadOnly: boolean; text: NoteText; onSingleEditorChange: (editor: Editor | null) => void; onTitleChange: (value: string) => void }) => {
    React.useEffect(() => onSingleEditorChange(liveEditor), [onSingleEditorChange]);
    typeTitle = onTitleChange;
    return React.createElement("div", { "data-testid": "editor-content", "data-read-only": isReadOnly, "data-text": `${text.font} ${text.textSize}` }, foot);
  },
}));
// A note that links here is among the references already, so it isn't counted twice.
vi.mock("@/hooks/use-links", () => ({ useBacklinks: () => [{ kind: "note", id: "n", label: "N" }, { kind: "task", id: "t", label: "T" }, { kind: "quote", id: "q", label: "Q" }] }));
vi.mock("@/components/notes/page/NoteFoot", () => ({
  NoteFoot: ({ blocks }: { blocks: unknown[] }) => React.createElement("div", { "data-testid": "foot" }, blocks.length),
}));
vi.mock("@/components/notes/NotesPageSkeleton", () => ({
  NotesEditorMainSkeleton: () => React.createElement("div", { "data-testid": "skeleton" }),
}));

function page(id: string): NotePageRow {
  return { id, user_id: "u1", title: "Project", properties: "{}", created_at: "2026-07-18T00:00:00.000Z", updated_at: "2026-07-18T00:00:00.000Z", deleted_at: null, folder_id: null };
}
function block(id: string, node: unknown, over: Partial<NoteBlockRow> = {}): NoteBlockRow {
  return { id, user_id: "u1", page_id: "page-1", parent_block_id: null, type: "text", content: serializeNoteDocument({ type: "doc", content: [node] }), sort_rank: "a0", updated_at: "2026-07-18T00:00:00.000Z", deleted_at: null, ...over };
}

async function renderShell() {
  const { NotePageShell } = await import("@/components/notes/page/NotePageShell");
  const container = document.createElement("div");
  let handle: NotePageShellHandle | null = null;
  let root: Root | null = null;
  const scroller = { current: document.createElement("div") };
  const props = {
    pageId: "page-1",
    notePageTitles: [],
    notePageIdByTitle: new Map<string, string>(),
    onNavigateToPage: vi.fn(),
    onCloseDeleteDialog: vi.fn(),
    onDeleteSuccess: vi.fn(),
    onStateChange: (h: NotePageShellHandle) => { handle = h; },
    scrollRef: scroller,
    isOutlineOpen: false,
    onOutlineOpenChange: vi.fn(),
  };
  await act(async () => {
    root = createRoot(container);
    root.render(React.createElement(NotePageShell, props));
  });
  await act(async () => { await Promise.resolve(); });
  /** Draws it again, as a change to the saved page does. */
  const redraw = () => act(async () => { root!.render(React.createElement(NotePageShell, { ...props })); });
  return { container, root: root!, getHandle: () => handle, redraw };
}

afterEach(() => {
  mockAttachmentsLoading = false;
  mockPageData = { page: null, blocks: [], isLoading: true };
  liveEditor?.destroy();
  liveEditor = null;
});

describe("NotePageShell (single-editor)", () => {
  it("mounts the editor with the outline beside it and the foot under it", async () => {
    mockPageData = {
      page: page("page-1"),
      isLoading: false,
      blocks: [
        block("b2", { type: "paragraph", content: [{ type: "text", text: "Intro" }] }, { sort_rank: "a1" }),
        block("b1", { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Heading" }] }, { sort_rank: "a0" }),
        block("b3", { type: "paragraph", content: [{ type: "text", text: "Nested" }] }, { parent_block_id: "b2", sort_rank: "a0" }),
      ],
    };
    liveEditor = new Editor({ extensions: buildNoteEditorExtensions(), content: assembleDoc(mockPageData.blocks as never) as never });
    const { container, root } = await renderShell();

    // Reached the editor, not the loading skeleton.
    expect(container.querySelector("[data-testid=editor-content]")).not.toBeNull();
    expect(container.querySelector("[data-testid=skeleton]")).toBeNull();

    expect(container.querySelector("[data-testid=foot]")?.textContent).toBe("3");
    const outline = [...container.querySelectorAll('nav[aria-label="In this note"] button')].map((row) => row.textContent);
    expect(outline).toEqual(["Heading", "Linked from 2"]);

    await act(async () => { root.unmount(); });
  });

  it("shows the skeleton while the page is loading", async () => {
    mockPageData = { page: null, blocks: [], isLoading: true };
    const { container, root } = await renderShell();
    expect(container.querySelector("[data-testid=skeleton]")).not.toBeNull();
    expect(container.querySelector("[data-testid=editor-content]")).toBeNull();
    await act(async () => { root.unmount(); });
  });

  it("waits for the files, whose banner would push the text down", async () => {
    mockPageData = { page: page("page-1"), isLoading: false, blocks: [] };
    mockAttachmentsLoading = true;
    const { container, root } = await renderShell();
    expect(container.querySelector("[data-testid=editor-content]")).toBeNull();
    await act(async () => { root.unmount(); });
  });

  it("holds the foot back until the text is there to stand under", async () => {
    mockPageData = { page: page("page-1"), isLoading: false, blocks: [] };
    const { container, root } = await renderShell();
    expect(container.querySelector("[data-testid=editor-content]")).not.toBeNull();
    expect(container.querySelector("[data-testid=foot]")).toBeNull();
    await act(async () => { root.unmount(); });
  });

  it("says so when the page isn't on this device", async () => {
    mockPageData = { page: null, blocks: [], isLoading: false };
    const { container, root } = await renderShell();
    expect(container.textContent).toContain("This note isn't on this device.");
    await act(async () => { root.unmount(); });
  });

  it("turns read-only at once, ahead of the saved page, and back again", async () => {
    mockPageData = { page: page("page-1"), isLoading: false, blocks: [] };
    const { container, root, getHandle } = await renderShell();
    const locked = () => container.querySelector("[data-testid=editor-content]")!.getAttribute("data-read-only");
    expect(locked()).toBe("false");
    await act(async () => getHandle()!.toggleReadOnly());
    expect([locked(), getHandle()!.isReadOnly]).toEqual(["true", true]);
    expect(mockUpdateProperties).toHaveBeenLastCalledWith("page-1", { locked: true });
    await act(async () => getHandle()!.toggleReadOnly());
    expect(locked()).toBe("false");
    expect(mockUpdateProperties).toHaveBeenLastCalledWith("page-1", { locked: undefined });
    await act(async () => { root.unmount(); });
  });

  it("changes the note's font and size at once, and takes the default off the page", async () => {
    mockPageData = { page: { ...page("page-1"), properties: JSON.stringify({ font: "inter", textSize: "huge" }) }, isLoading: false, blocks: [] };
    const { container, root, getHandle } = await renderShell();
    const shown = () => container.querySelector("[data-testid=editor-content]")!.getAttribute("data-text");
    expect(shown()).toBe("inter null");
    await act(async () => getHandle()!.setText({ textSize: "large" }));
    expect([shown(), getHandle()!.text.textSize]).toEqual(["inter large", "large"]);
    expect(mockUpdateProperties).toHaveBeenLastCalledWith("page-1", { textSize: "large" });
    await act(async () => getHandle()!.setText({ font: null }));
    expect(shown()).toBe("null large");
    expect(mockUpdateProperties).toHaveBeenLastCalledWith("page-1", { font: undefined });
    await act(async () => { root.unmount(); });
  });

  it("leaves a read-only note alone when Ctrl+Z is pressed", async () => {
    const blocks = [block("b1", { type: "paragraph", content: [{ type: "text", text: "tea" }] })];
    mockPageData = { page: page("page-1"), isLoading: false, blocks };
    liveEditor = new Editor({ element: document.createElement("div"), extensions: buildNoteEditorExtensions(), content: assembleDoc(blocks as never) as never });
    const { root, getHandle } = await renderShell();
    act(() => { liveEditor!.commands.insertContentAt(2, "more "); });
    expect(liveEditor.state.doc.textContent).toBe("more tea");
    await act(async () => getHandle()!.toggleReadOnly());
    const undo = () => act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true })); });
    await undo();
    expect(liveEditor.state.doc.textContent).toBe("more tea");
    await act(async () => getHandle()!.toggleReadOnly());
    await undo();
    expect(liveEditor.state.doc.textContent).toBe("tea");
    await act(async () => { root.unmount(); });
  });

  it("takes up a title changed elsewhere, but not over one being typed", async () => {
    mockPageData = { page: page("page-1"), isLoading: false, blocks: [] };
    const { root, getHandle, redraw } = await renderShell();
    expect(getHandle()!.title).toBe("Project");
    mockPageData = { ...mockPageData, page: { ...page("page-1"), title: "Renamed" } };
    await redraw();
    expect(getHandle()!.title).toBe("Renamed");
    await act(async () => typeTitle("Renamed here"));
    mockPageData = { ...mockPageData, page: { ...page("page-1"), title: "Renamed again" } };
    await redraw();
    expect(getHandle()!.title).toBe("Renamed here");
    await act(async () => { root.unmount(); });
  });

  it("opens find with Ctrl+F, and Escape puts it away", async () => {
    const blocks = [block("b1", { type: "paragraph", content: [{ type: "text", text: "tea and more tea" }] })];
    mockPageData = { page: page("page-1"), isLoading: false, blocks };
    liveEditor = new Editor({ element: document.createElement("div"), extensions: buildNoteEditorExtensions(), content: assembleDoc(blocks as never) as never });
    const { container, root } = await renderShell();
    const field = () => container.querySelector<HTMLInputElement>("[role=search] input");
    expect(field()).toBeNull();
    const press = new KeyboardEvent("keydown", { key: "f", ctrlKey: true, bubbles: true, cancelable: true });
    await act(async () => { document.dispatchEvent(press); });
    expect(press.defaultPrevented).toBe(true);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), "tea");
      field()!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container.querySelector("[role=status]")!.textContent).toBe("1 of 2");
    await act(async () => { field()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(field()).toBeNull();
    expect(liveEditor.view.dom.querySelector(".note-find")).toBeNull();
    await act(async () => { root.unmount(); });
  });

  it("runs the tools at the note's end until the caret has been in the text", async () => {
    // Scrolling the caret into view measures it, which jsdom can't do.
    Range.prototype.getClientRects = () => [new DOMRect()] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => new DOMRect();
    const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
    const blocks = [block("b1", paragraph("one"), { sort_rank: "a0" }), block("b2", paragraph("two"), { sort_rank: "a1" })];
    mockPageData = { page: page("page-1"), isLoading: false, blocks };
    const element = document.createElement("div");
    document.body.appendChild(element);
    liveEditor = new Editor({ element, extensions: buildNoteEditorExtensions(), content: assembleDoc(blocks as never) as never });
    const text = () => liveEditor!.state.doc.children.map((node) => `${node.firstChild!.type.name}:${node.textContent}`);

    const { root, getHandle } = await renderShell();
    act(() => getHandle()!.insertBlock());
    expect(text()).toEqual(["paragraph:one", "paragraph:two", "paragraph:/"]);
    act(() => getHandle()!.insertBlock());
    expect(text()).toEqual(["paragraph:one", "paragraph:two", "paragraph:"]);

    // Now it has been: the tool works on the caret's own line.
    act(() => { liveEditor!.commands.setTextSelection(3); });
    act(() => getHandle()!.toggleChecklist());
    expect(text()[0]).toBe("taskLine:one");
    act(() => { liveEditor!.commands.setTextSelection(5); });
    act(() => getHandle()!.startLink());
    expect(text()[0]).toBe("taskLine:one [[");
    await act(async () => { root.unmount(); });
  });
});
