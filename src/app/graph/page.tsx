"use client";

/**
 * The vault graph: every linked item across every app, as one map.
 *
 * It lives at `/graph` rather than under `/notes` because it maps the whole
 * vault, not the notes app: a task linking a bookmark is a node here.
 */

import { useRouter } from "next/navigation";

import { NotesGraphView } from "@/components/notes/graph/NotesGraphView";

export default function GraphPage() {
  const router = useRouter();
  return <NotesGraphView onOpenPage={(pageId) => router.push(`/notes/${pageId}`)} />;
}
