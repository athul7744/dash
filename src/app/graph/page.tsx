"use client";

/**
 * The vault graph: every linked item across every app, as one map.
 *
 * It lives at `/graph` rather than under `/notes` because it maps the whole
 * vault, not the notes app: a task linking a bookmark is a node here.
 */

import { NotesGraphView } from "@/components/notes/graph/NotesGraphView";
import { dispatchOpenEntity } from "@/components/links/EntityRefNode";

export default function GraphPage() {
  return <NotesGraphView onOpenPage={(pageId) => dispatchOpenEntity("note", pageId)} />;
}
