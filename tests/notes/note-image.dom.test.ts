import { afterEach, expect, it, vi } from "vitest";

const drawn = vi.hoisted(() => ({ html: "", animation: "" }));
vi.mock("html-to-image", () => {
  const draw = async (node: HTMLElement) => {
    drawn.html = node.outerHTML;
    drawn.animation = [node, node.querySelector<HTMLElement>(".body")!].map((part) => part.style.animation).join();
    return new Blob(["x"], { type: "image/png" });
  };
  return { toBlob: draw, toPng: draw, toCanvas: draw };
});

import { pictureOfNote } from "@/lib/notes/note-image";

afterEach(() => {
  document.body.innerHTML = "";
});

it("draws the note without its controls, selection or entrance, and leaves the page as it was", async () => {
  document.body.innerHTML = `<div id="sheet"><button class="not-in-picture">Add icon</button><div class="body ProseMirror-selectednode">Words<img class="ProseMirror-separator" alt=""></div></div>`;
  const before = document.body.innerHTML;
  await pictureOfNote(document.getElementById("sheet")!);
  expect(drawn.html).toContain("Words");
  expect(drawn.html).not.toContain("Add icon");
  expect(drawn.html).not.toContain("ProseMirror-selectednode");
  // Its missing address would be fetched as the page itself, and the picture would fail.
  expect(drawn.html).not.toContain("<img");
  // The page itself too: still at the start of its fade, it would be drawn as nothing.
  expect(drawn.animation).toBe("none,none");
  expect(document.body.innerHTML).toBe(before);
});
