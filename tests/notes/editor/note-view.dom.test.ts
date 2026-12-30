/// <reference types="vitest/globals" />

/** What the note page adds over its editor: folding, find, and the lock. */

import { LexoRank } from "lexorank";
import { Editor } from "@tiptap/core";

import { assembleDoc, decomposeDoc, type BlockDocumentRow } from "@/lib/notes/editor/block-document";
import { buildNoteEditorExtensions } from "@/lib/notes/editor/extensions";
import { findMatches, findStateOf, setFindQuery, stepFind } from "@/lib/notes/editor/find";
import { foldingIn, reveal, setAllFolded, toggleFold } from "@/lib/notes/editor/folding";
import { serializeNoteDocument } from "@/lib/notes/notes-content";

vi.mock("@/lib/powersync/db", () => ({ db: { execute: vi.fn(), writeTransaction: vi.fn() } }));

const editors: Editor[] = [];
let rank = LexoRank.middle();
const line = (id: string, node: object, parent: string | null = null): BlockDocumentRow => {
  rank = rank.genNext();
  return { id, parent_block_id: parent, sort_rank: rank.format(), type: "text", content: serializeNoteDocument({ type: "doc", content: [node] }) };
};
const p = (text: string, marks?: object[]) => ({ type: "paragraph", content: text ? [{ type: "text", text, ...(marks ? { marks } : {}) }] : [] });
const h = (level: number, text: string) => ({ type: "heading", attrs: { level }, content: [{ type: "text", text }] });

function open(rows: BlockDocumentRow[]) {
  const element = document.createElement("div");
  document.body.appendChild(element);
  const editor = new Editor({ element, extensions: buildNoteEditorExtensions(), content: assembleDoc(rows) as never });
  editors.push(editor);
  return editor;
}
const posOf = (editor: Editor, id: string) => {
  let at = -1;
  editor.state.doc.descendants((node, pos) => {
    if (node.attrs.blockId === id) at = pos;
  });
  return at;
};
const away = (editor: Editor) => [...editor.view.dom.querySelectorAll(".is-folded-away")].map((block) => block.getAttribute("data-block-id"));

const outline = () => [
  line("intro", p("intro")),
  line("a", h(1, "A")),
  line("a1", p("under a")),
  line("b", h(2, "B")),
  line("b1", p("under b")),
  line("b2", p("nested"), "b1"),
  line("c", h(1, "C")),
  line("c1", p("under c")),
];

beforeEach(() => localStorage.clear());
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
  document.body.replaceChildren();
});

describe("the space around a block", () => {
  it("goes by what the block is, and follows a change of it", () => {
    const editor = open([
      line("text", p("a line")),
      line("head", h(2, "A heading")),
      line("rule", { type: "horizontalRule" }),
      line("quote", { type: "blockquote", content: [p("said")] }),
      line("code", { type: "codeBlock", content: [{ type: "text", text: "x" }] }),
      line("coloured", { ...p("a line"), attrs: { color: "blue" } }),
    ]);
    const kinds = () => [...editor.view.dom.querySelectorAll<HTMLElement>(".note-block")].map((block) => block.dataset.kind);
    expect(kinds()).toEqual(["text", "heading", "rule", "box", "box", "box"]);

    editor.chain().setTextSelection(posOf(editor, "text") + 2).updateAttributes("paragraph", { color: "green" }).run();
    expect(kinds()[0]).toBe("box");
  });
});

describe("folding", () => {
  it("hides what is under a heading, up to the next one as high", () => {
    const editor = open(outline());
    expect(toggleFold(editor.view, posOf(editor, "b"))).toBe(true);
    expect(away(editor)).toEqual(["b1"]);
    expect(editor.view.dom.querySelector('[data-block-id="b"] > .note-fold')!.textContent).toBe("2 lines hidden");
    toggleFold(editor.view, posOf(editor, "a"));
    expect(away(editor)).toEqual(["a1", "b", "b1"]);
    // B is still folded inside A.
    toggleFold(editor.view, posOf(editor, "a"));
    expect(away(editor)).toEqual(["b1"]);
  });

  it("hides the blocks nested under a line, and offers nothing on a line with none", () => {
    const editor = open(outline());
    toggleFold(editor.view, posOf(editor, "b1"));
    expect(away(editor)).toEqual(["b2"]);
    expect(toggleFold(editor.view, posOf(editor, "c1"))).toBe(false);
    expect(editor.view.dom.querySelector('[data-block-id="c1"]')!.classList.contains("can-fold")).toBe(false);
  });

  it("changes nothing that is saved, and is remembered on this device", () => {
    const editor = open(outline());
    const before = JSON.stringify(editor.getJSON());
    const onUpdate = vi.fn();
    editor.on("update", onUpdate);
    (editor.view.dom.querySelector('[data-block-id="b"] > .note-fold') as HTMLElement).click();
    expect(onUpdate).not.toHaveBeenCalled();
    expect(JSON.stringify(editor.getJSON())).toBe(before);
    expect(away(open(outline()))).toEqual(["b1"]);
  });

  it("opens when the caret lands inside, and moves the caret out when it folds", () => {
    const editor = open(outline());
    editor.commands.setTextSelection(posOf(editor, "b1") + 2);
    toggleFold(editor.view, posOf(editor, "b"));
    expect(away(editor)).toEqual(["b1"]);
    expect(editor.state.selection.$head.parent.textContent).toBe("B");
    editor.commands.setTextSelection(posOf(editor, "b2") + 2);
    expect(away(editor)).toEqual([]);
  });

  it("folds and opens everything, and opens just enough to show one place", () => {
    const editor = open(outline());
    expect(foldingIn(editor.state)).toEqual({ any: true, folded: false });
    setAllFolded(editor.view, true);
    expect(foldingIn(editor.state).folded).toBe(true);
    expect(away(editor)).toEqual(["a1", "b", "b1", "b2", "c1"]);
    reveal(editor.view, posOf(editor, "b1") + 1);
    expect(away(editor)).toEqual(["b2", "c1"]);
    setAllFolded(editor.view, false);
    expect(away(editor)).toEqual([]);
  });
});

describe("find in note", () => {
  it("ignores case and accents, and a change of style inside a word", () => {
    const editor = open([line("a", { type: "paragraph", content: [{ type: "text", text: "Ca" }, { type: "text", text: "fé", marks: [{ type: "bold" }] }, { type: "text", text: " and cafe" }] })]);
    const found = findMatches(editor.state.doc, "CAFE");
    expect(found.map(({ from, to }) => editor.state.doc.textBetween(from, to))).toEqual(["Café", "cafe"]);
    expect(findMatches(editor.state.doc, "  ")).toEqual([]);
  });

  it("finds a link chip by its words", () => {
    const editor = open([line("a", { type: "paragraph", content: [{ type: "entityRef", attrs: { kind: "note", id: "n", label: "Harbour plan" } }] })]);
    expect(findMatches(editor.state.doc, "harbour")).toEqual([expect.objectContaining({ node: true })]);
  });

  it("goes round the matches both ways, opening what hides one", () => {
    const editor = open([line("a", h(1, "tea")), line("a1", p("more tea")), line("b", h(1, "tea again"))]);
    setAllFolded(editor.view, true);
    setFindQuery(editor.view, "tea");
    expect(findStateOf(editor.view)).toMatchObject({ index: 0 });
    expect(away(editor)).toEqual(["a1"]);
    stepFind(editor.view, 1);
    expect(away(editor)).toEqual([]);
    expect(editor.view.dom.querySelector(".note-find-current")!.closest("[data-block-id]")!.getAttribute("data-block-id")).toBe("a1");
    stepFind(editor.view, -1);
    stepFind(editor.view, -1);
    expect(findStateOf(editor.view)).toMatchObject({ index: 2 });
    setFindQuery(editor.view, "");
    expect(editor.view.dom.querySelector(".note-find")).toBeNull();
  });
});

describe("a read-only note", () => {
  it("refuses edits but takes those from another device, and still folds", () => {
    const editor = open(outline());
    editor.setEditable(false, false);
    editor.view.dispatch(editor.state.tr.insertText("no", 3));
    expect(editor.state.doc.textContent).not.toContain("no");
    editor.view.dispatch(editor.state.tr.insertText("yes", 3).setMeta("addToHistory", false));
    expect(editor.state.doc.textContent).toContain("yes");
    toggleFold(editor.view, posOf(editor, "b"));
    expect(away(editor)).toEqual(["b1"]);
    editor.setEditable(true, false);
    editor.view.dispatch(editor.state.tr.insertText("again", 3));
    expect(editor.state.doc.textContent).toContain("again");
  });
});

describe("a task in a note", () => {
  const embed = { type: "taskEmbed", attrs: { taskId: "t1", label: "Buy rope" } };

  it("is stored as a line with a link, which any copy of Dash can read, and comes back a task", () => {
    const editor = open([line("a", p("x"))]);
    const stored = decomposeDoc({ type: "doc", content: [{ type: "block", attrs: { blockId: "a", blockType: "text" }, content: [embed] }] })[0].content;
    expect(JSON.parse(stored).content).toEqual([
      { type: "paragraph", attrs: { embed: "task" }, content: [{ type: "entityRef", attrs: { kind: "task", id: "t1", label: "Buy rope" } }] },
    ]);
    expect(assembleDoc([{ ...line("a", p("")), content: stored }]).content![0].content).toEqual([embed]);
    // The schema takes it.
    expect(() => editor.schema.nodeFromJSON(embed).check()).not.toThrow();
  });

  it("leaves an ordinary line with one task link as it is", () => {
    const plain = { type: "paragraph", content: [{ type: "entityRef", attrs: { kind: "task", id: "t1", label: "Buy rope" } }] };
    expect(assembleDoc([line("a", plain)]).content![0].content![0].type).toBe("paragraph");
  });
});
