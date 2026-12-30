"use client";

import { useCallback, useState, useSyncExternalStore } from "react";

const STORAGE_KEY = "notes.desktop-panels";

const listeners = new Set<() => void>();

/** Whether the pages panel is shown. It is, until someone hides it. */
function readShowPages(): boolean {
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") as { showDesktopPagesRail?: unknown } | null;
    return stored?.showDesktopPagesRail !== false;
  } catch {
    return true;
  }
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

export type PagesSection = "favorites" | "recent" | "folders" | "tags";

/** Which parts of the note screen are open: the pages panel, its groups, and the phone's drawer. */
export function useNotesLayoutState() {
  const showDesktopPagesPanel = useSyncExternalStore(subscribe, readShowPages, () => true);
  const setShowDesktopPagesPanel = useCallback((show: boolean) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ showDesktopPagesRail: show }));
    } catch {
      // Storage can be full or blocked; the panel then forgets, which is all it can do.
    }
    listeners.forEach((listener) => listener());
  }, []);

  const [isPagesDrawerOpen, setIsPagesDrawerOpen] = useState(false);
  const [isOutlineOpen, setIsOutlineOpen] = useState(false);
  const [pagesSectionOpen, setPagesSectionOpen] = useState<Record<PagesSection, boolean>>({
    favorites: true,
    recent: true,
    folders: true,
    tags: true,
  });
  const [openTagKeys, setOpenTagKeys] = useState<ReadonlySet<string>>(() => new Set());

  const togglePagesSection = (section: PagesSection) => {
    setPagesSectionOpen((current) => ({ ...current, [section]: !current[section] }));
  };

  const toggleTagGroup = (key: string) => {
    setOpenTagKeys((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  };

  const areAllPagesSectionsOpen = Object.values(pagesSectionOpen).every(Boolean);
  const toggleAllPagesSections = () => {
    const open = !areAllPagesSectionsOpen;
    setPagesSectionOpen({ favorites: open, recent: open, folders: open, tags: open });
  };

  return {
    showDesktopPagesPanel,
    setShowDesktopPagesPanel,
    isPagesDrawerOpen,
    setIsPagesDrawerOpen,
    isOutlineOpen,
    setIsOutlineOpen,
    pagesSectionOpen,
    togglePagesSection,
    openTagKeys,
    toggleTagGroup,
    areAllPagesSectionsOpen,
    toggleAllPagesSections,
  };
}
