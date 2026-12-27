"use client";

import { useDerivedState } from "@/hooks/use-derived-state";

/**
 * Whether the list or a note is on screen. It follows the address, except between
 * a press and the address changing, when it is already where the press leads.
 */
export function useNotesSurfaceState(selectedPageId: string | null) {
  const resolved = selectedPageId ? "note" : "list";
  const [pending, setPending] = useDerivedState<string, "note" | "list" | null>(selectedPageId ?? "", () => null);

  return {
    isDisplayingOverview: (pending ?? resolved) === "list",
    transitionToEditor: () => setPending("note"),
    transitionToOverview: () => setPending("list"),
  };
}
