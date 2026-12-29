import { afterEach, expect, it, vi } from "vitest";

const drawn = vi.hoisted(() => ({ html: "", animation: "" }));
vi.mock("html-to-image", () => {
  const draw = async (node: HTMLElement) => {
    drawn.html = node.outerHTML;
    drawn.animation = node.querySelector<HTMLElement>(".body")!.style.animation;
    return new Blob(["x"], { type: "image/png" });
  };
  return { toBlob: draw, toPng: draw, toCanvas: draw };
});

import { pictureOfNote } from "@/lib/notes/note-image";

afterEach(() => {
  document.body.innerHTML = "";
});

it("draws the note without its controls, selection or entrance, and leaves the page as it was", async () => {
  document.body.innerHTML = `<div id="sheet"><button class="not-in-picture">Add icon</button><div class="body ProseMirror-selectednode">Words</div></div>`;
  const before = document.body.innerHTML;
  await pictureOfNote(document.getElementById("sheet")!);
  expect(drawn.html).toContain("Words");
  expect(drawn.html).not.toContain("Add icon");
  expect(drawn.html).not.toContain("ProseMirror-selectednode");
  expect(drawn.animation).toContain("none");
  expect(document.body.innerHTML).toBe(before);
});
