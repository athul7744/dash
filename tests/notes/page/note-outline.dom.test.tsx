import { act, fireEvent, render, screen } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/lib/powersync/db", () => ({ db: {} }));

import { NoteOutlineMargin } from "@/components/notes/page/NoteOutline";
import { buildNoteEditorExtensions } from "@/lib/notes/editor/extensions";

/** Which heading the margin marks, over the elements the real editor draws. */

const heading = (blockId: string, text: string) => ({
  type: "block",
  attrs: { blockId },
  content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text }] }],
});
const entry = (blockId: string, text: string) => ({ blockId, text, level: 2, indentLevel: 0 });

let editor: Editor;
let scroller: HTMLDivElement;
afterEach(() => {
  editor.destroy();
  scroller.remove();
});

it("marks the heading being read, though one just typed isn't in the outline yet", async () => {
  scroller = document.createElement("div");
  scroller.className = "note-sheet";
  document.body.appendChild(scroller);
  editor = new Editor({ element: scroller, extensions: buildNoteEditorExtensions(), content: { type: "doc", content: [heading("new", "Typed"), heading("a", "First"), heading("b", "Second")] } });
  const at = (id: string, top: number) => {
    scroller.querySelector(`[data-block-id="${id}"]`)!.getBoundingClientRect = () => ({ top }) as DOMRect;
  };
  at("new", 0);
  at("a", 40);
  at("b", 400);

  render(<NoteOutlineMargin outline={[entry("a", "First"), entry("b", "Second")]} linkedCount={0} onPick={vi.fn()} scrollRef={{ current: scroller }} />);
  const read = async () => {
    fireEvent.scroll(scroller);
    await act(async () => { await new Promise((resolve) => requestAnimationFrame(resolve)); });
    return screen.getByRole("button", { current: "location" }).textContent;
  };
  expect(await read()).toBe("First");
  at("b", 50);
  expect(await read()).toBe("Second");
});
