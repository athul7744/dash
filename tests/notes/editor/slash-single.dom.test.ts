/// <reference types="vitest/globals" />

/**
 * Slash detection + application on the single document: a `/token` at a line's
 * start or after a space is detected; applying converts the block's content node (heading),
 * toggles a color, or converts to a query block — leaving siblings/children
 * untouched.
 */

import { LexoRank } from "lexorank";
import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";

import { buildNoteEditorExtensions } from "@/lib/notes/editor/extensions";
import { assembleDoc, decomposeDoc, type BlockDocumentRow } from "@/lib/notes/editor/block-document";
import { getSlashContext, applySlashCommand } from "@/lib/notes/editor/slash-single";
import { embedCommand, getFilteredSlashCommands, slashCommands, querySlashCommand, colorSlashCommands, dateSlashCommands } from "@/components/notes/NoteBlockEditorSlash";
import { serializeNoteDocument } from "@/lib/notes/notes-content";

vi.mock("@/lib/powersync/db", () => ({ db: { execute: vi.fn(), writeTransaction: vi.fn() } }));

const RANK_0 = LexoRank.middle().format();
const RANK_1 = LexoRank.middle().genNext().format();

function content(nodes: unknown[]): string {
  return serializeNoteDocument({ type: "doc", content: nodes });
}

function makeEditor(rows: BlockDocumentRow[]) {
  const element = document.createElement("div");
  document.body.appendChild(element);
  return new Editor({ element, extensions: buildNoteEditorExtensions(), content: assembleDoc(rows) as never });
}

/** Place the cursor at the end of the first block's paragraph. */
function cursorInFirstBlock(editor: Editor) {
  let pos = -1;
  editor.state.doc.descendants((node, p) => {
    if (pos < 0 && node.type.name === "paragraph") pos = p + node.nodeSize - 1;
    return pos < 0;
  });
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos)));
}

const twoBlocks: BlockDocumentRow[] = [
  { id: "b1", parent_block_id: null, sort_rank: RANK_0, type: "text", content: content([{ type: "paragraph" }]) },
  { id: "b2", parent_block_id: null, sort_rank: RANK_1, type: "text", content: content([{ type: "paragraph", content: [{ type: "text", text: "keep me" }] }]) },
];

describe("slash-single", () => {
  it("finds a / at a line's start or after a space, and nowhere else", () => {
    const at = (line: object, offset?: number) => {
      const editor = makeEditor([{ ...twoBlocks[0], content: content([line]) }]);
      const end = editor.state.doc.firstChild!.firstChild!.content.size;
      editor.commands.setTextSelection(2 + (offset ?? end));
      const ctx = getSlashContext(editor);
      editor.destroy();
      return ctx && [ctx.query, ctx.to - ctx.from];
    };
    const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
    expect(at(p("/h1"))).toEqual(["h1", 3]);
    expect(at(p("see /to"))).toEqual(["to", 3]);
    expect(at({ ...p("see /"), type: "heading", attrs: { level: 2 } })).toEqual(["", 1]);
    expect(at({ ...p("see /"), type: "taskLine" })).toEqual(["", 1]);
    // Only what is before the caret is the command.
    expect(at(p("see /to later"), 7)).toEqual(["to", 3]);
    expect(at({ type: "paragraph", content: [{ type: "dateToken", attrs: { date: "Dec 5, 2026" } }, { type: "text", text: "/to" }] })).toEqual(["to", 3]);

    for (const text of ["and/or", "https://a.com/x", "1 / 2", "/usr/bin"]) expect(at(p(text)), text).toBeNull();
    expect(at({ type: "paragraph", content: [{ type: "text", text: "cd /usr", marks: [{ type: "code" }] }] })).toBeNull();
    expect(at({ ...p("cd /usr"), type: "codeBlock" })).toBeNull();
  });

  it("offers a bookmark, not a task, for /embed", () => {
    expect(getFilteredSlashCommands("embed").map((command) => command.id)).toEqual(["link-embed"]);
  });

  it("puts the chosen task in the note, with a line to go on from", () => {
    const editor = makeEditor([twoBlocks[0]]);
    cursorInFirstBlock(editor);
    editor.commands.insertContent("/task");
    const command = slashCommands.find((c) => c.id === "task")!;
    applySlashCommand(editor, embedCommand(command, "taskEmbed", { id: "t1", label: "Buy rope" }), getSlashContext(editor)!);
    expect(editor.state.doc.children.map((block) => block.firstChild!.type.name)).toEqual(["taskEmbed", "paragraph"]);
    expect(editor.state.doc.firstChild!.firstChild!.attrs).toEqual({ id: "t1", label: "Buy rope", url: null });
    expect(editor.state.selection.$head.parent.type.name).toBe("paragraph");
    editor.destroy();
  });

  it("leaves the note alone when its text moved while a picker was open", () => {
    const editor = makeEditor([twoBlocks[1], { ...twoBlocks[0], sort_rank: RANK_1 + "1" }]);
    editor.commands.setTextSelection(editor.state.doc.content.size - 2);
    editor.commands.insertContent("/task");
    const ctx = getSlashContext(editor)!;
    const command = embedCommand(slashCommands.find((c) => c.id === "task")!, "taskEmbed", { id: "t1", label: "Buy rope" });
    // As a change from another device does: the line above grows.
    editor.view.dispatch(editor.state.tr.insertText("so ", 2));
    const before = editor.getJSON();
    expect(applySlashCommand(editor, command, ctx)).toBe(false);
    expect(editor.getJSON()).toEqual(before);
    expect(applySlashCommand(editor, command, getSlashContext(editor)!)).toBe(true);
    expect(editor.state.doc.children.map((block) => block.firstChild!.type.name)).toEqual(["paragraph", "taskEmbed", "paragraph"]);
    editor.destroy();
    expect(applySlashCommand(editor, command, ctx)).toBe(false);
  });

  it("converts the current block to a heading without touching siblings", () => {
    const editor = makeEditor(twoBlocks);
    cursorInFirstBlock(editor);
    editor.commands.insertContent("/h1");
    const ctx = getSlashContext(editor)!;
    const h1 = slashCommands.find((c) => c.id === "heading-1")!;
    applySlashCommand(editor, h1, ctx);

    const decomposed = decomposeDoc(editor.getJSON());
    expect(JSON.parse(decomposed[0].content).content[0]).toMatchObject({ type: "heading", attrs: { level: 1 } });
    // Sibling untouched.
    expect(JSON.parse(decomposed[1].content).content[0].content[0].text).toBe("keep me");
    editor.destroy();
  });

  it("applies a color to the current block's content node", () => {
    const editor = makeEditor(twoBlocks);
    cursorInFirstBlock(editor);
    editor.commands.insertContent("/green");
    const ctx = getSlashContext(editor)!;
    const green = colorSlashCommands.find((c) => c.id === "color-green")!;
    applySlashCommand(editor, green, ctx);

    const decomposed = decomposeDoc(editor.getJSON());
    expect(JSON.parse(decomposed[0].content).content[0].attrs.color).toBe("green");
    editor.destroy();
  });

  it("converts a block into a query block (type + node)", () => {
    const editor = makeEditor(twoBlocks);
    cursorInFirstBlock(editor);
    editor.commands.insertContent("/query");
    const ctx = getSlashContext(editor)!;
    applySlashCommand(editor, querySlashCommand, ctx);

    const decomposed = decomposeDoc(editor.getJSON());
    expect(decomposed[0].type).toBe("query");
    expect(JSON.parse(decomposed[0].content).content[0].type).toBe("queryBlock");
    editor.destroy();
  });

  /** Run a command typed at the end of `line`, then type "Z" where it left the caret. */
  const typed = (line: object, id: string, type = "text") => {
    const editor = makeEditor([{ ...twoBlocks[0], type, content: content([line]) }]);
    editor.commands.setTextSelection(2 + editor.state.doc.firstChild!.firstChild!.content.size);
    editor.commands.insertContent("/x");
    const command = [...slashCommands, ...dateSlashCommands, ...colorSlashCommands, querySlashCommand].find((c) => c.id === id)!;
    applySlashCommand(editor, command, getSlashContext(editor)!);
    editor.view.dispatch(editor.state.tr.insertText("Z"));
    const blocks = decomposeDoc(editor.getJSON()).map((block) => ({ type: block.type, line: JSON.parse(block.content).content[0] }));
    editor.destroy();
    return blocks;
  };
  const words = [{ type: "text", text: "ab " }];

  it("puts a date in the line, whatever its kind, with the caret after it", () => {
    for (const type of ["paragraph", "heading", "taskLine"]) {
      const [{ line }] = typed({ type, content: words }, "date-today");
      expect(line.type).toBe(type);
      expect(line.content.map((n: { type: string; text?: string }) => n.text ?? n.type)).toEqual(["ab ", "dateToken", "Z"]);
    }
    expect(typed({ type: "paragraph" }, "date-today")[0].line.content.map((n: { type: string }) => n.type)).toEqual(["dateToken", "text"]);
  });

  it("changes the line's kind and keeps its words and color", () => {
    const line = { type: "paragraph", attrs: { color: "blue" }, content: words };
    expect(typed(line, "heading-2")).toMatchObject([{ type: "text", line: { type: "heading", attrs: { level: 2, color: "blue" }, content: [{ text: "ab Z" }] } }]);
    expect(typed(line, "task-list")).toMatchObject([{ type: "task", line: { type: "taskLine", content: [{ text: "ab Z" }] } }]);
    expect(typed({ type: "taskLine", content: words }, "text", "task")).toMatchObject([{ type: "text", line: { type: "paragraph", content: [{ text: "ab Z" }] } }]);
    expect(typed(line, "quote")[0].line).toMatchObject({ type: "blockquote", content: [{ content: [{ text: "ab Z" }] }] });
    expect(typed({ type: "taskLine", content: words }, "color-green", "task")[0].line.attrs.color).toBe("green");
  });

  it("writes a date into code as its text", () => {
    const line = { type: "paragraph", content: [...words, { type: "dateToken", attrs: { date: "Dec 5, 2026" } }, { type: "text", text: " " }] };
    expect(typed(line, "code-block")[0].line).toMatchObject({ type: "codeBlock", content: [{ text: "ab {Dec 5, 2026} Z" }] });
  });

  it("opens a block that holds no text below the line, with a line to go on from", () => {
    const kinds = (blocks: ReturnType<typeof typed>) => blocks.map(({ line }) => line.type);
    const divided = typed({ type: "paragraph", content: words }, "horizontal-rule");
    expect(kinds(divided)).toEqual(["paragraph", "horizontalRule", "paragraph"]);
    expect(divided[0].line.content[0].text).toBe("ab ");
    expect(divided[2].line.content[0].text).toBe("Z");
    expect(typed({ type: "paragraph" }, "query").map((b) => b.type)).toEqual(["query", "text"]);
    expect(kinds(typed({ type: "paragraph", content: words }, "table"))).toEqual(["paragraph", "table", "paragraph"]);
  });
});
