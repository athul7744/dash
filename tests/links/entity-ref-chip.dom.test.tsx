/// <reference types="vitest/globals" />

/** The inline `[[ ]]` chip says it is a link, so it has to open like one. */

import { EditorContent, useEditor } from "@tiptap/react";
import { Document } from "@tiptap/extension-document";
import { Paragraph } from "@tiptap/extension-paragraph";
import { Text } from "@tiptap/extension-text";
import { fireEvent, render, waitFor } from "@testing-library/react";

import { EntityRefNode, OPEN_ENTITY_EVENT } from "@/components/links/EntityRefNode";

function Editor() {
  const editor = useEditor({
    extensions: [Document, Paragraph, Text, EntityRefNode],
    immediatelyRender: false,
    content: { type: "doc", content: [{ type: "paragraph", content: [{ type: EntityRefNode.name, attrs: { kind: "task", id: "t1", label: "Water plants" } }] }] },
  });
  return <EditorContent editor={editor} />;
}

it("opens on a click and on Enter, and on no other key", async () => {
  const opened: unknown[] = [];
  const listen = (event: Event) => opened.push((event as CustomEvent).detail);
  window.addEventListener(OPEN_ENTITY_EVENT, listen);
  const { container } = render(<Editor />);
  const chip = await waitFor(() => {
    const el = container.querySelector("[role='link']");
    if (!el) throw new Error("no chip yet");
    return el;
  });

  fireEvent.click(chip);
  fireEvent.keyDown(chip, { key: "a" });
  expect(opened).toHaveLength(1);
  fireEvent.keyDown(chip, { key: "Enter" });
  expect(opened).toHaveLength(2);
  expect(opened[1]).toMatchObject({ kind: "task", id: "t1" });
  window.removeEventListener(OPEN_ENTITY_EVENT, listen);
});
