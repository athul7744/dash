"use client";

import { useEditorState } from "@tiptap/react";
import type { Editor } from "@tiptap/core";
import { Plus } from "lucide-react";

import { addLine } from "@/lib/notes/editor/block-commands";

import { blockKind } from "./blockNodeViewDom";

/** Code, a table, a picture or a colored block that ends the note: Enter stays inside it. */
function endsInBox({ editor }: { editor: Editor | null }): boolean {
  let block = editor?.state.doc.lastChild;
  while (block?.type.name === "block") {
    if (["box", "rule"].includes(blockKind(block.firstChild))) return true;
    block = block.lastChild;
  }
  return false;
}

/** Starts a line under a note that ends in something other than text. */
export function LastLine({ editor }: { editor: Editor | null }) {
  const isShown = useEditorState({ editor, selector: endsInBox });
  if (!editor || !isShown) return null;
  return (
    <button
      type="button"
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        const { doc } = editor.state;
        editor.commands.command(({ state, dispatch }) => addLine(doc.content.size - doc.lastChild!.nodeSize, "below")(state, dispatch));
        editor.view.focus();
      }}
      className="mt-2 -ml-2 flex h-11 items-center gap-1.5 rounded-full pr-3.5 pl-2 font-sans text-sm text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:h-9"
    >
      <Plus className="size-4" aria-hidden />
      Add a line
    </button>
  );
}
