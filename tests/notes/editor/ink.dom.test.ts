/// <reference types="vitest/globals" />

/** Coloured words, highlights and callouts: from the editor to a row and back, and out as Markdown. */

import { readFileSync } from "node:fs";

import { Editor, getSchema } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";

import { slashCommands } from "@/components/notes/NoteBlockEditorSlash";
import { blockStyle, setBlockStyle } from "@/lib/notes/editor/block-commands";
import { assembleDoc, decomposeDoc, type BlockDocumentRow } from "@/lib/notes/editor/block-document";
import { buildNoteEditorExtensions } from "@/lib/notes/editor/extensions";
import { INK_COLORS } from "@/lib/notes/editor/ink";
import { markdownToBlockNodes } from "@/lib/notes/editor/markdown-paste";
import { inkAt, setInk } from "@/lib/notes/editor/note-tools";
import { applySlashCommand, getSlashContext } from "@/lib/notes/editor/slash-single";
import { serializeNoteDocument, serializeNoteDocumentToMarkdown } from "@/lib/notes/notes-content";

vi.mock("@/lib/powersync/db", () => ({ db: { execute: vi.fn(), writeTransaction: vi.fn() } }));
Range.prototype.getClientRects = () => [new DOMRect()] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

const rowOf = (...content: unknown[]): BlockDocumentRow => ({ id: "b1", parent_block_id: null, sort_rank: "a0", type: "text", content: serializeNoteDocument({ type: "doc", content }) });
const paragraph = (text: string) => ({ type: "paragraph", ...(text ? { content: [{ type: "text", text }] } : {}) });

function open(row: BlockDocumentRow): Editor {
  const element = document.createElement("div");
  document.body.append(element);
  return new Editor({ element, extensions: buildNoteEditorExtensions(), content: assembleDoc([row]) as never });
}
const saved = (editor: Editor) => ({ ...rowOf(), content: decomposeDoc(editor.getJSON())[0].content });
const lineOf = (row: BlockDocumentRow) => JSON.parse(row.content).content[0];
const select = (editor: Editor, from: number, to: number) => editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, from, to)));

describe("colour on words", () => {
  it("is kept beside plain words in the row, and comes back the same", () => {
    const editor = open(rowOf(paragraph("Buy red paint")));
    select(editor, 6, 9);
    setInk(editor, true, "text", "red");
    select(editor, 7, 15);
    editor.commands.toggleBold();
    setInk(editor, true, "highlight", "yellow");
    expect(inkAt(editor)).toEqual({ text: "red", highlight: "yellow" });

    const row = saved(editor);
    const line = lineOf(row);
    expect(line.attrs.ink).toEqual([[4, 7, "text", "red"], [5, 13, "highlight", "yellow"]]);
    expect(line.content.map((node: { text: string }) => node.text)).toEqual(["Buy r", "ed paint"]);
    expect(row.content).not.toMatch(/textColor|textHighlight/);

    const again = open(row);
    expect(again.getJSON()).toEqual(editor.getJSON());
    expect(saved(again).content).toBe(row.content);
    expect(again.view.dom.querySelector('[data-ink="red"]')?.textContent).toBe("r");
  });

  it("comes off again, and leaves the row as if it had never been there", () => {
    const plain = rowOf(paragraph("Buy red paint"));
    const editor = open(plain);
    const before = saved(editor).content;
    select(editor, 6, 9);
    setInk(editor, true, "text", "red");
    expect(saved(editor).content).not.toBe(before);
    setInk(editor, true, "text", null);
    expect(saved(editor).content).toBe(before);
  });

  it("carries on to what is typed next", () => {
    const editor = open(rowOf(paragraph("Hi")));
    select(editor, 4, 4);
    setInk(editor, true, "text", "blue");
    editor.view.dispatch(editor.state.tr.insertText(" you"));
    expect(lineOf(saved(editor)).attrs.ink).toEqual([[2, 6, "text", "blue"]]);
  });

  it("passes over colours it can't read", () => {
    const row = rowOf({ ...paragraph("Hello"), attrs: { ink: [[0, 2, "text", "mauve"], "x", [3, 99, "text", "red"]] } });
    expect(open(row).view.dom.querySelector("[data-ink]")?.textContent).toBe("lo");
  });
});

describe("a copy of Dash without colours or callouts", () => {
  it("still reads the words", () => {
    const known = buildNoteEditorExtensions().filter((extension) => !["textColor", "textHighlight"].includes(extension.name));
    const schema = getSchema(known);
    const editor = open(rowOf({ type: "blockquote", attrs: { callout: "tip" }, content: [paragraph("Warm the pan")] }));
    editor.commands.selectAll();
    setInk(editor, true, "text", "red");
    const line = lineOf(saved(editor));
    expect(line.content[0].attrs.ink).toEqual([[0, 12, "text", "red"]]);
    const node = schema.nodeFromJSON(line);
    node.check();
    expect(node.textContent).toBe("Warm the pan");
  });
});

describe("callouts", () => {
  it("start from the slash menu, around the line's own words", () => {
    const editor = open(rowOf(paragraph("Mind the gap /warning")));
    select(editor, 23, 23);
    applySlashCommand(editor, slashCommands.find((command) => command.id === "callout-warning")!, getSlashContext(editor)!);
    expect(lineOf(saved(editor))).toMatchObject({ type: "blockquote", attrs: { callout: "warning" }, content: [{ type: "paragraph" }] });
    expect(editor.view.dom.querySelector('blockquote[data-callout="warning"]')?.textContent).toBe("Mind the gap ");
  });

  it("and block colours take each other's place, and None clears either", () => {
    const editor = open(rowOf({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Read me" }] }));
    const run = (style: Parameters<typeof setBlockStyle>[0]) => setBlockStyle(style, 0)(editor.state, editor.view.dispatch.bind(editor.view));
    const style = () => blockStyle(editor.state.doc.firstChild!);
    run({ color: "green" });
    expect(lineOf(saved(editor))).toMatchObject({ type: "heading", attrs: { level: 2, color: "green" } });
    run({ callout: "note" });
    run({ callout: "tip" });
    expect(lineOf(saved(editor))).toMatchObject({ type: "blockquote", attrs: { callout: "tip" } });
    expect(lineOf(saved(editor)).attrs.color ?? null).toBeNull();
    expect(style()).toEqual({ callout: "tip" });
    run({ color: "blue" });
    expect(lineOf(saved(editor))).toMatchObject({ type: "paragraph", attrs: { color: "blue" }, content: [{ text: "Read me" }] });
    run(null);
    expect(style()).toBeNull();
    expect(lineOf(saved(editor))).toMatchObject({ type: "paragraph", content: [{ text: "Read me" }] });
  });

  it("can't be made of a to-do, which can still be coloured; a plain quote stays a quote", () => {
    const todo = open({ ...rowOf({ type: "taskLine", attrs: { checked: false }, content: [{ type: "text", text: "Pack" }] }), type: "task" });
    expect(setBlockStyle({ callout: "tip" }, 0)(todo.state, todo.view.dispatch.bind(todo.view))).toBe(false);
    setBlockStyle({ color: "pink" }, 0)(todo.state, todo.view.dispatch.bind(todo.view));
    expect(lineOf(saved(todo))).toMatchObject({ type: "taskLine", attrs: { color: "pink" } });

    const quote = open(rowOf({ type: "blockquote", content: [paragraph("So it goes")] }));
    setBlockStyle({ color: "gray" }, 0)(quote.state, quote.view.dispatch.bind(quote.view));
    setBlockStyle(null, 0)(quote.state, quote.view.dispatch.bind(quote.view));
    expect(lineOf(saved(quote)).type).toBe("blockquote");
  });

  it("leave and arrive as GitHub's alerts, and a plain quote stays one", () => {
    const [block] = markdownToBlockNodes("> [!CAUTION]\n> Hot **pan**\n>\n> Use a cloth");
    expect(block.content![0]).toMatchObject({ type: "blockquote", attrs: { callout: "warning" } });
    expect(block.content![0].content).toHaveLength(2);
    expect(serializeNoteDocumentToMarkdown({ type: "doc", content: block.content })).toBe("> [!WARNING]\n> Hot **pan**\n> Use a cloth");
    expect(markdownToBlockNodes("> Just words")[0].content![0].attrs?.callout).toBeUndefined();
  });
});

it("draws every colour so it can be read, on the page and on its own highlight or callout", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
  const light = (c: number[]) => [0.2126, 0.7152, 0.0722].reduce((sum, w, i) => sum + w * (c[i] <= 0.03928 ? c[i] / 12.92 : ((c[i] + 0.055) / 1.055) ** 2.4), 0);
  const contrast = (a: number[], b: number[]) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  const names = [...INK_COLORS.map((color) => `data-ink="${color}"`), ...["note", "tip", "important", "warning"].map((kind) => `data-callout="${kind}"`)];
  for (const name of names) {
    for (const [prefix, page, words] of [["", "#fafafa", "#0c0c0f"], [".dark ", "#050506", "#fafafa"]]) {
      const found = css.match(new RegExp(`^${prefix.replace(".", "\\.")}\\[${name}\\].*?: (#\\w{6});(?: --(?:mark|callout-wash): (#\\w{6});)?`, "m"));
      const hex = found?.[1];
      expect(hex, prefix + name).toBeTruthy();
      // Dark washes are the colour itself, thinned over the page.
      const behind = found![2] ? rgb(found![2]) : rgb(page).map((v, i) => v * 0.72 + rgb(hex!)[i] * 0.28);
      if (name.startsWith("data-callout")) expect(contrast(rgb(hex!), behind), `icon on ${prefix + name}`).toBeGreaterThanOrEqual(3);
      expect(contrast(rgb(hex!), rgb(page)), prefix + name).toBeGreaterThanOrEqual(4.5);
      expect(contrast(rgb(words), behind), `words on ${prefix + name}`).toBeGreaterThanOrEqual(4.5);
    }
  }
});
