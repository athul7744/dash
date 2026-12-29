/// <reference types="vitest/globals" />

/** A copied note, as Markdown and as plain words. */

import { markdownToBlockNodes } from "@/lib/notes/editor/markdown-paste";
import { exportNote } from "@/lib/notes/note-export";
import { pictureScale } from "@/lib/notes/note-image";

const paragraph = (...content: object[]) => ({ type: "paragraph", content });
const text = (value: string, ...marks: string[]) => ({ type: "text", text: value, marks: marks.map((type) => ({ type })) });
const block = (...content: object[]) => ({ type: "block", content });

const document = {
  type: "doc",
  content: [
    block({ type: "heading", attrs: { level: 2 }, content: [text("Route")] }),
    block(
      paragraph(text("Start "), text("early", "bold"), text(" with "), { type: "entityRef", attrs: { kind: "note", id: "n", label: "Asha" } }),
      block(paragraph(text("Water")), block(paragraph(text("Two litres")))),
      block(paragraph(text("Map"))),
    ),
    block(paragraph()),
    block({ type: "taskLine", attrs: { checked: true }, content: [text("Book the bus")] }),
    block({ type: "taskLine", attrs: { checked: false }, content: [text("Pack")] }),
    block({ type: "image", attrs: { attachmentId: "a1", alt: "" } }),
    block({ type: "codeBlock", attrs: { language: "sh" }, content: [text("ls\ncd")] }),
  ],
};
const note = { emoji: "🌊", title: "Coast walk", summary: "One day out", tags: ["trips"], document };

it("copies as Markdown", () => {
  expect(exportNote(note, "markdown")).toBe(
    [
      "# 🌊 Coast walk", "", "One day out", "", "Tags: #trips", "", "## Route", "", "Start **early** with Asha", "",
      "- Water", "  - Two litres", "- Map", "- [x] Book the bus", "- [ ] Pack", "", "```sh", "ls", "cd", "```",
    ].join("\n"),
  );
});

it("copies as plain words", () => {
  expect(exportNote(note, "text")).toBe(
    [
      "🌊 Coast walk", "", "One day out", "", "Tags: #trips", "", "Route", "", "Start early with Asha", "",
      "- Water", "  - Two litres", "- Map", "[x] Book the bus", "[ ] Pack", "", "ls", "cd",
    ].join("\n"),
  );
});

it("comes back the same when its Markdown is pasted", () => {
  const list = "- One\n  - Two\n    ```js\n    a\n    ```\n- Three";
  const pasted = { type: "doc", content: [block(paragraph(text("Top")), ...markdownToBlockNodes(list))] };
  expect(exportNote({ title: "T", document: pasted }, "markdown")).toBe(`# T\n\nTop\n\n- One\n  - Two\n    - \`\`\`js\n      a\n      \`\`\`\n- Three`);
});

it("draws a long note less sharp, and gives up on one no canvas can hold", () => {
  expect(pictureScale(400, 800)).toBe(3);
  expect(pictureScale(400, 8000)).toBe(2);
  expect(pictureScale(400, 17_000)).toBeNull();
});
