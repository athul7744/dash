"use client";

import { useStoredChoice } from "@/hooks/use-stored-choice";
import { DEFAULT_OVERVIEW_VIEW, OVERVIEW_VIEW_STORAGE_KEY, OVERVIEW_VIEWS } from "@/lib/notes/overview-view";

/** The notes list's layout, remembered on this device. */
export function useNotesOverviewView() {
  const [view, setView] = useStoredChoice(OVERVIEW_VIEW_STORAGE_KEY, OVERVIEW_VIEWS, DEFAULT_OVERVIEW_VIEW);
  return { view, setView };
}
