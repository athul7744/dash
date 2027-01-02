"use client";

import { PathLine, PathStep } from "@/components/notes/PathLine";
import type { PageNavEntry } from "@/hooks/use-page-nav-stack";

/** The path to the open page: Notes, then the pages you came through. */
export function NotesPageBreadcrumb({
  stack,
  currentTitle,
  onOpenList,
  onOpenPage,
}: {
  stack: PageNavEntry[];
  currentTitle: string;
  onOpenList: () => void;
  onOpenPage: (pageId: string) => void;
}) {
  return (
    <PathLine
      label="Path to this note"
      steps={[
        <PathStep key="notes" onClick={onOpenList}>Notes</PathStep>,
        ...stack.map((entry, index) => (
          <PathStep key={`${entry.pageId}-${index}`} onClick={() => onOpenPage(entry.pageId)}>{entry.title || "Untitled"}</PathStep>
        )),
      ]}
      current={currentTitle || "Untitled"}
    />
  );
}
