import { getSchema } from "@tiptap/core";
import { expect, it, vi } from "vitest";

vi.mock("@powersync/react", () => ({ useQuery: () => ({ data: [] }), useStatus: () => ({}) }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/" }));

import { assembleDoc, decomposeDoc, type BlockDocumentRow } from "@/lib/notes/editor/block-document";
import { buildNoteEditorExtensions } from "@/lib/notes/editor/extensions";
import { serializeNoteDocument } from "@/lib/notes/notes-content";
import { getNextRank } from "@/lib/shared/ranked-order";
import { starterNote, type StarterLine } from "@/lib/shared/starter-note";

it("is a note the editor can open, holding every kind of thing it talks about", () => {
  const rows: BlockDocumentRow[] = [];
  const add = (lines: readonly StarterLine[], parent: string | null) => {
    let rank = getNextRank();
    for (const { type, content, under } of lines) {
      const id = `b${rows.length}`;
      rows.push({ id, parent_block_id: parent, sort_rank: rank, type, content: serializeNoteDocument(content) });
      rank = getNextRank([rank]);
      if (under) add(under, id);
    }
  };
  add(starterNote({ task: { id: "t", title: "Task" }, bookmark: { id: "b", title: "Page", url: "https://x.example" }, today: new Date(2027, 0, 1) }), null);

  const doc = assembleDoc(rows);
  const node = getSchema(buildNoteEditorExtensions()).nodeFromJSON(doc);
  node.check();
  const seen = new Set<string>();
  node.descendants((child) => {
    seen.add(child.type.name);
    for (const mark of child.marks) seen.add(mark.type.name);
  });
  for (const kind of ["heading", "blockquote", "taskLine", "entityRef", "taskEmbed", "bookmarkEmbed", "table", "codeBlock", "mathBlock", "bold", "italic", "strike", "link", "textColor", "textHighlight"]) expect(seen, kind).toContain(kind);
  // Opening it changes nothing, so it isn't saved again for having been read.
  expect(decomposeDoc(node.toJSON()).map(({ blockId, parentId }) => [blockId, parentId])).toEqual(rows.map((row) => [row.id, row.parent_block_id]));
});
