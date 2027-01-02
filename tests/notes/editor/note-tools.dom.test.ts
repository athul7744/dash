/// <reference types="vitest/globals" />

/**
 * The phone's tool bar: each tool must put the document in the state its menu
 * watches for, whether or not the caret has ever been in the text.
 */

import { LexoRank } from "lexorank";
import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";

import { buildNoteEditorExtensions } from "@/lib/notes/editor/extensions";
import { assembleDoc, decomposeDoc, type BlockDocumentRow } from "@/lib/notes/editor/block-document";
import { getPageReferenceQuery } from "@/lib/notes/editor-document-helpers";
import { lookAt, openInsertMenu, setTextStyle, startLink, toggleChecklist, toggleLook } from "@/lib/notes/editor/note-tools";
import { getSlashContext } from "@/lib/notes/editor/slash-single";
import { serializeNoteDocument } from "@/lib/notes/notes-content";

vi.mock("@/lib/powersync/db", () => ({ db: { execute: vi.fn(), writeTransaction: vi.fn() } }));

// Scrolling the caret into view measures it, which jsdom can't do.
Range.prototype.getClientRects = () => [new DOMRect()] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

function makeEditor(...contents: unknown[]) {
  let rank = LexoRank.middle();
  const rows: BlockDocumentRow[] = contents.map((node, i) => {
    rank = rank.genNext();
    return { id: `b${i}`, parent_block_id: null, sort_rank: rank.format(), type: "text", content: serializeNoteDocument({ type: "doc", content: [node] }) };
  });
  const element = document.createElement("div");
  document.body.appendChild(element);
  return new Editor({ element, extensions: buildNoteEditorExtensions(), content: assembleDoc(rows) as never });
}

const text = (value: string) => ({ type: "paragraph", content: value ? [{ type: "text", text: value }] : [] });
const lines = (editor: Editor) =>
  decomposeDoc(editor.getJSON()).map((row) => {
    const node = JSON.parse(row.content).content[0];
    return `${row.type}:${node.type}:${(node.content ?? []).map((n: { text?: string }) => n.text ?? "").join("")}`;
  });

/** Select `value`, or put the caret at its end. */
function select(editor: Editor, value: string, caret = false) {
  editor.state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text?.includes(value)) return true;
    const from = pos + node.text.indexOf(value);
    const to = from + value.length;
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, caret ? to : from, to)));
    return false;
  });
}

describe("openInsertMenu", () => {
  it("opens the menu on a new line after the one the caret is in", () => {
    const editor = makeEditor(text("one"), text("two"));
    select(editor, "one", true);
    openInsertMenu(editor, true);
    expect(lines(editor)).toEqual(["text:paragraph:one", "text:paragraph:/", "text:paragraph:two"]);
    expect(getSlashContext(editor)?.query).toBe("");
    editor.destroy();
  });

  it("uses an empty line rather than leaving it as a gap", () => {
    const editor = makeEditor(text("one"), text(""));
    openInsertMenu(editor, false);
    expect(lines(editor)).toEqual(["text:paragraph:one", "text:paragraph:/"]);
    editor.destroy();
  });

  it("works at the end of the note when the caret was never placed", () => {
    const editor = makeEditor(text("one"), text("two"));
    openInsertMenu(editor, false);
    expect(lines(editor)).toEqual(["text:paragraph:one", "text:paragraph:two", "text:paragraph:/"]);
    expect(getSlashContext(editor)).not.toBeNull();
    editor.destroy();
  });

  it("closes the menu when pressed again", () => {
    const editor = makeEditor(text("one"), text(""));
    openInsertMenu(editor, false);
    openInsertMenu(editor, true);
    expect(getSlashContext(editor)).toBeNull();
    expect(lines(editor)).toEqual(["text:paragraph:one", "text:paragraph:"]);
    editor.destroy();
  });
});

describe("startLink", () => {
  it("opens the picker at the caret, a space clear of the word before", () => {
    const editor = makeEditor(text("see"));
    select(editor, "see", true);
    startLink(editor, true);
    expect(lines(editor)).toEqual(["text:paragraph:see [["]);
    expect(getPageReferenceQuery(editor)?.query).toBe("");
    editor.destroy();
  });

  it("searches for the selected words and will replace them", () => {
    const editor = makeEditor(text("the coast walk today"));
    select(editor, "coast walk");
    startLink(editor, true);
    const query = getPageReferenceQuery(editor)!;
    expect(query.query).toBe("coast walk");
    expect(editor.state.doc.textBetween(query.from, query.to)).toBe("[[coast walk");
    editor.destroy();
  });

  it("starts on a new line at the end when the caret was never placed", () => {
    const editor = makeEditor(text("one"));
    startLink(editor, false);
    expect(lines(editor)).toEqual(["text:paragraph:one", "text:paragraph:[["]);
    editor.destroy();
  });

  it("does not type into code", () => {
    const editor = makeEditor({ type: "codeBlock", content: [{ type: "text", text: "let a" }] });
    select(editor, "let a", true);
    startLink(editor, true);
    expect(lines(editor)[0]).toBe("text:codeBlock:let a");
    expect(getPageReferenceQuery(editor)).not.toBeNull();
    editor.destroy();
  });
});

describe("toggleChecklist", () => {
  it("turns the line into a checkbox and back, keeping its words", () => {
    const editor = makeEditor(text("milk"));
    select(editor, "milk", true);
    toggleChecklist(editor, true);
    expect(lines(editor)).toEqual(["task:taskLine:milk"]);
    toggleChecklist(editor, true);
    expect(lines(editor)).toEqual(["text:paragraph:milk"]);
    editor.destroy();
  });

  it("covers every selected line", () => {
    const editor = makeEditor(text("milk"), text("eggs"), text("later"));
    let to = 0;
    editor.state.doc.descendants((node, pos) => {
      if (node.text === "eggs") to = pos + 2;
      return true;
    });
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 3, to)));
    toggleChecklist(editor, true);
    expect(lines(editor)).toEqual(["task:taskLine:milk", "task:taskLine:eggs", "text:paragraph:later"]);
    editor.destroy();
  });

  it("adds a checkbox at the end when the caret was never placed", () => {
    const editor = makeEditor(text("one"));
    toggleChecklist(editor, false);
    expect(lines(editor)).toEqual(["text:paragraph:one", "task:taskLine:"]);
    editor.destroy();
  });

  it("leaves code alone and opens a checkbox below it", () => {
    const editor = makeEditor({ type: "codeBlock", content: [{ type: "text", text: "let a" }] });
    select(editor, "let a", true);
    toggleChecklist(editor, true);
    expect(lines(editor)).toEqual(["text:codeBlock:let a", "task:taskLine:"]);
    editor.destroy();
  });
});

describe("the format menu", () => {
  it("changes the selected words and their line, and says how they look", () => {
    const editor = makeEditor(text("one two"));
    select(editor, "two");
    expect(lookAt(editor)).toEqual({ marks: [], level: null });
    toggleLook(editor, true, "bold");
    toggleLook(editor, true, "italic");
    setTextStyle(editor, 2);
    expect(lookAt(editor)).toEqual({ marks: ["bold", "italic"], level: 2 });
    toggleLook(editor, true, "bold");
    setTextStyle(editor, null);
    expect(lookAt(editor)).toEqual({ marks: ["italic"], level: null });
    editor.destroy();
  });

  it("starts a heading on a new last line when the caret was never placed", () => {
    const editor = makeEditor(text("one"));
    setTextStyle(editor, 1, false);
    expect(lines(editor)).toEqual(["text:paragraph:one", "text:heading:"]);
    editor.destroy();
  });

  it("calls a checkbox neither text nor a heading", () => {
    const editor = makeEditor(text("one"));
    select(editor, "one", true);
    toggleChecklist(editor, true);
    expect(lookAt(editor).level).toBeUndefined();
    editor.destroy();
  });
});
