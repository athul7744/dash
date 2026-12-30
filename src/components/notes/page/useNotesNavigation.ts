"use client";

import { startTransition, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import type { usePageNavStack } from "@/hooks/use-page-nav-stack";
import { preloadNote, type NotePageRow } from "@/hooks/use-notes";

type PageNavStack = ReturnType<typeof usePageNavStack>;

type UseNotesNavigationParams = {
  selectedPageId: string | null;
  navStack: PageNavStack;
  allPages: NotePageRow[];
  transitionToEditor: () => void;
  transitionToOverview: () => void;
  /** Called when a page opens, so the phone's drawer and sheets get out of its way. */
  onPageOpened?: () => void;
  /** Where the list is: `/notes`, or the folder it was last on. */
  listHref?: string;
  /** The open page's title as the shell knows it. */
  shellPageTitleDraft?: string;
};

export function useNotesNavigation({
  selectedPageId,
  navStack,
  allPages,
  transitionToEditor,
  transitionToOverview,
  onPageOpened,
  listHref = "/notes",
  shellPageTitleDraft,
}: UseNotesNavigationParams) {
  const router = useRouter();

  const [openingTitle, setOpeningTitle] = useState({ pageId: "", title: "" });
  const appNavigationRef = useRef(false);
  // The page this screen showed last. Empty on arrival from another app, where
  // the stored page is somewhere the reader was earlier, not where they came from.
  const cameFrom = useRef<string | null>(null);
  const titleOf = useCallback((pageId: string) => allPages.find((page) => page.id === pageId)?.title || "", [allPages]);

  // Moves the app made keep the trail themselves (`appNavigationRef`). The rest
  // land here: the browser's back and forward, a link inside the text, and
  // arriving from another app. This writes to the trail's own store, not to
  // React state, so it stays a plain synchronization effect.
  useEffect(() => {
    const previous = navStack.arrive(selectedPageId);
    if (appNavigationRef.current) {
      appNavigationRef.current = false;
      return;
    }
    if (previous === selectedPageId) return;
    if (!selectedPageId) {
      navStack.clear();
      return;
    }
    navStack.step(cameFrom.current ? { pageId: cameFrom.current, title: titleOf(cameFrom.current) } : null, selectedPageId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPageId]);

  useEffect(() => {
    cameFrom.current = selectedPageId;
  }, [selectedPageId]);

  // What is being typed wins, then the page's own title. `openingTitle` covers a
  // page just created, which isn't among the pages yet.
  const currentPageTitle = selectedPageId
    ? shellPageTitleDraft || titleOf(selectedPageId) || (openingTitle.pageId === selectedPageId ? openingTitle.title : "")
    : "";

  const goTo = useCallback(async (pageId: string, title: string) => {
    await preloadNote(pageId);
    setOpeningTitle({ pageId, title });
    onPageOpened?.();
    appNavigationRef.current = true;
    transitionToEditor();
    startTransition(() => {
      router.push(`/notes/${pageId}`);
    });
  }, [onPageOpened, router, transitionToEditor]);

  const goToList = useCallback((href: string = listHref) => {
    navStack.clear();
    appNavigationRef.current = true;
    transitionToOverview();
    startTransition(() => {
      router.push(href);
    });
  }, [navStack, router, transitionToOverview, listHref]);

  const openPageById = useCallback((pageId: string, targetTitle?: string) => {
    if (pageId === selectedPageId) {
      onPageOpened?.();
      return;
    }
    navStack.step(selectedPageId ? { pageId: selectedPageId, title: currentPageTitle } : null, pageId);
    goTo(pageId, targetTitle?.trim() || titleOf(pageId));
  }, [selectedPageId, titleOf, currentPageTitle, navStack, goTo, onPageOpened]);

  /** Tapping a step of the path goes back to it. */
  const openCrumb = useCallback((pageId: string) => {
    const entry = navStack.popTo(pageId);
    goTo(pageId, entry?.title ?? "");
  }, [navStack, goTo]);

  return {
    currentPageTitle,
    openPageById,
    openCrumb,
    goToList,
  };
}
