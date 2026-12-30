"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Columns3, Network } from "lucide-react";

import { AppHeader } from "@/components/AppHeader";
import { MainButton } from "@/components/shell/MainButton";
import { FolderBar, type FolderPlace } from "@/components/notes/folders/FolderBar";
import { useToast } from "@/components/toast/ToastProvider";
import { ManagePropertiesDialog } from "@/components/notes/ManagePropertiesDialog";
import { NotesEditorMainSkeleton } from "@/components/notes/NotesPageSkeleton";
import { NotesPageBreadcrumb } from "@/components/notes/NotesPageBreadcrumb";
import { PagePeekPopover } from "@/components/notes/PagePeekPopover";
import type { InkAtCaret } from "@/components/notes/page/TextColorButton";
import { NoteDesktopBar, NotePhoneBar, NoteTools, type NoteBarProps } from "@/components/notes/page/NoteBars";
import { NotePageShell, type NotePageShellHandle } from "@/components/notes/page/NotePageShell";
import { NotesListBar } from "@/components/notes/page/NotesListBar";
import { NotesOverview } from "@/components/notes/page/NotesOverview";
import { NotesPageSearchPopup } from "@/components/notes/page/NotesPageSearchPopup";
import { NotesPagesDrawer, NotesPagesPanel } from "@/components/notes/page/NotesPagesPanel";
import { useNotesLayoutState } from "@/components/notes/page/useNotesLayoutState";
import { useNotesNavigation } from "@/components/notes/page/useNotesNavigation";
import { useNotesPageDerivedState } from "@/components/notes/page/useNotesPageDerivedState";
import { useNotesSurfaceState } from "@/components/notes/page/useNotesSurfaceState";
import { normalizePageEmoji, parseProperties } from "@/components/notes/page/utils";
import type { NormalizedNotePage } from "@/components/notes/page/types";
import { usePagePeek } from "@/components/notes/usePagePeek";
import { ManageTagsLink } from "@/components/tasks/ManageTagsLink";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { SEARCH_POPUP_CLOSE_ANIMATION_MS } from "@/components/ui/search-popup";
import { useEdgeSwipe } from "@/hooks/use-edge-swipe";
import { useFolders } from "@/hooks/use-folders";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useNewItemParam } from "@/hooks/use-new-item-param";
import { useAllNotePages, useAllNotePagesWithPreview, useFavoriteNotePages, useRecentNotePages, RECENT_PAGE_SIZE, type FolderFilter } from "@/hooks/use-notes";
import { usePageNavStack } from "@/hooks/use-page-nav-stack";
import { useSettled } from "@/hooks/use-settled";
import { useAllTags } from "@/hooks/use-tags";
import { createNoteFromText, createStarterPage, normalizeNotePageTitle, toggleNotePageFavorite } from "@/lib/notes/notes";
import { setPageFolder } from "@/lib/notes/folders";
import { buildTagDirectory } from "@/lib/notes/tag-directory";
import { HEADER_ACTION } from "@/components/ui/tool-button";
import { getApp } from "@/lib/shared/apps";

const notesApp = getApp("notes");

/** How many the list loads at a time while a tag is chosen: most of what loads is then filtered out. */
const RECENT_PAGE_SIZE_FILTERED = 128;

const listHrefOf = (place: FolderPlace) => (place ? `/notes?folder=${encodeURIComponent(place)}` : "/notes");

/**
 * The full notes workspace: the list of notes, or one open note with the ways to
 * the others beside it. Rendered from the notes *layout* so it persists across
 * `[[...slug]]` param changes and sits above the route loading boundary: going
 * from note to note never remounts it. The surface is derived from the pathname.
 */
export function NotesWorkspace() {
  const pathname = usePathname();
  // `/notes/<id>` opens that note, bare `/notes` is the list.
  const slug = pathname.startsWith("/notes/") ? decodeURIComponent(pathname.slice("/notes/".length).split("/")[0]) : null;
  const selectedPageId = slug || null;
  const navStack = usePageNavStack();
  const layout = useNotesLayoutState();
  const { toast } = useToast();

  // `?folder=<id>` narrows the list to a folder, and `unfiled` to the notes in none.
  const folders = useFolders();
  const folderParam = useSearchParams().get("folder");
  // A folder that isn't here, deleted or not synced yet, narrows nothing.
  const isKnownFolder = folderParam === "unfiled" || folders.isLoading || folders.rows.some((row) => row.id === folderParam);
  const place: FolderPlace = !selectedPageId && folderParam && isKnownFolder ? folderParam : null;
  // An open note has no folder in its address, and goes back to the list it came from.
  const [listPlace, setListPlace] = useState<FolderPlace>(place);
  if (!selectedPageId && listPlace !== place) setListPlace(place);
  const folderFilter = useMemo<FolderFilter>(() => (place && place !== "unfiled" ? { folderId: place } : place === "unfiled" ? "unfiled" : null), [place]);
  /** Where a note made on the list goes. */
  const newNoteFolderId = place !== "unfiled" ? place : null;
  const isPhone = useMediaQuery("(max-width: 639px)");

  const [isCreatingPage, setIsCreatingPage] = useState(false);
  const [isPageSearchOpen, setIsPageSearchOpen] = useState(false);
  const [pageSearchQuery, setPageSearchQuery] = useState("");
  /** The page the delete question is about, while it is being asked. */
  const [deletingPageId, setDeletingPageId] = useState<string | null>(null);
  const [isManagePropertiesOpen, setIsManagePropertiesOpen] = useState(false);
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);

  // The open note reports its state here, and the bars around it draw from that.
  const [reportedHandle, setReportedHandle] = useState<NotePageShellHandle | null>(null);
  // Until the next note reports in, the last one's buttons would act on the wrong page.
  const note = reportedHandle && reportedHandle.pageId === selectedPageId ? reportedHandle : null;

  // Undo and redo change with every edit, so they travel apart from the rest.
  const [undoState, setUndoState] = useState({ canUndo: false, canRedo: false });
  const handleUndoStateChange = useCallback((state: { canUndo: boolean; canRedo: boolean }) => {
    setUndoState((prev) => (prev.canUndo === state.canUndo && prev.canRedo === state.canRedo ? prev : state));
  }, []);

  // ─── Pages ───────────────────────────────────────────────────────────────
  const { pages: allPages = [] } = useAllNotePages();
  // Summaries cost a block read per page, so they wait for the popup that shows them.
  const { pages: searchPages = [] } = useAllNotePagesWithPreview(isPageSearchOpen);
  const [recentLimit, setRecentLimit] = useState(RECENT_PAGE_SIZE);
  const { pages: recentPages = [], isLoading: isLoadingRecentPages, isStale: isRecentStale } = useRecentNotePages(recentLimit, folderFilter);
  const { pages: favoritePageRows = [], isLoading: isLoadingFavorites } = useFavoriteNotePages();
  const { tags: allTags } = useAllTags();

  const {
    canCreatePageFromSearch,
    favoritePages,
    filteredSearchPages,
    normalizedSearchQuery,
    notePageIdByTitle,
    notePageTitles,
    notePageEmojiByTitle,
    recentAccessPages,
    tagsByPage,
  } = useNotesPageDerivedState({
    allPages,
    searchPages,
    recentPages,
    favoritePageRows,
    pageSearchQuery,
  });

  const isInPlace = useMemo(() => {
    const known = new Set(folders.rows.map((row) => row.id));
    return (page: { folder_id: string | null }) =>
      place === null || (place === "unfiled" ? !page.folder_id || !known.has(page.folder_id) : page.folder_id === place);
  }, [place, folders.rows]);
  const favoritesHere = useMemo(() => favoritePages.filter(isInPlace), [favoritePages, isInPlace]);
  // The last folder's rows stay for a moment after a move to another.
  const recentHere = useMemo(() => recentAccessPages.filter(isInPlace), [recentAccessPages, isInPlace]);

  // Read once for both groups. `properties` is what marks a locked note.
  const folderPages = useMemo(
    () => allPages.map((page) => ({ id: page.id, title: page.title, emoji: normalizePageEmoji(parseProperties(page.properties).emoji), properties: page.properties, folderId: page.folder_id })),
    [allPages],
  );
  const tagDirectory = useMemo(
    () => buildTagDirectory(folderPages.filter((page) => isInPlace({ folder_id: page.folderId })), allTags, tagsByPage),
    [folderPages, allTags, tagsByPage, isInPlace],
  );
  // A tag that was deleted, or taken off its last note, filters nothing.
  const selectedTag = tagDirectory.find((tag) => tag.id === selectedTagId) ?? null;

  // The window only grows once the current one has loaded, so a sentinel still in
  // view can't ask again while a read is in flight.
  const recentStep = selectedTag ? RECENT_PAGE_SIZE_FILTERED : RECENT_PAGE_SIZE;
  const loadMoreRecent = useCallback(() => {
    setRecentLimit((current) => (recentPages.length >= current ? current + recentStep : current));
  }, [recentPages.length, recentStep]);

  // Settled once, not "loading right now": the recent-pages query re-runs on
  // every block write, and gating the list on its raw flag sent the whole screen
  // back to a skeleton each time you returned to it.
  // Both groups together, or Favorites would arrive late and push the rest down.
  const isLoading = !useSettled(isLoadingRecentPages || isLoadingFavorites || folders.isLoading);

  const { isDisplayingOverview, transitionToEditor, transitionToOverview } = useNotesSurfaceState(selectedPageId);

  // ─── The edited time shows its full date for a few seconds when pressed ──
  const [absoluteTimeFor, setAbsoluteTimeFor] = useState<string | null>(null);
  useEffect(() => {
    if (!absoluteTimeFor) return;
    const timeoutId = window.setTimeout(() => setAbsoluteTimeFor(null), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [absoluteTimeFor]);

  // ─── Moving between pages ────────────────────────────────────────────────
  const { setIsPagesDrawerOpen, setIsOutlineOpen } = layout;
  const handlePageOpened = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    setIsPagesDrawerOpen(false);
    setIsOutlineOpen(false);
  }, [setIsPagesDrawerOpen, setIsOutlineOpen]);

  const { currentPageTitle, openPageById, openCrumb, goToList } = useNotesNavigation({
    selectedPageId,
    navStack,
    allPages,
    transitionToEditor,
    transitionToOverview,
    onPageOpened: handlePageOpened,
    listHref: listHrefOf(listPlace),
    shellPageTitleDraft: note?.title,
  });

  const openFolder = (next: FolderPlace) => {
    // On the list only the address changes. `router` would fetch the page again.
    if (isDisplayingOverview) window.history.pushState(null, "", listHrefOf(next));
    else {
      setIsPagesDrawerOpen(false);
      goToList(listHrefOf(next));
    }
  };
  const moveOpenNote = (folderId: string | null) => {
    if (selectedPageId) void setPageFolder(selectedPageId, folderId).catch(() => toast({ message: "Couldn't move the note", kind: "failed" }));
  };

  // Each note opens at its top; the scroller itself stays mounted between them.
  const noteScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    noteScrollRef.current?.scrollTo?.({ top: 0 });
  }, [selectedPageId]);

  // One popup, asked for in two ways: to find a note, or to name a new one.
  const [popupPurpose, setPopupPurpose] = useState<"find" | "new">("find");
  const openPopup = (purpose: "find" | "new") => {
    setIsPagesDrawerOpen(false);
    setPageSearchQuery("");
    setPopupPurpose(purpose);
    setIsPageSearchOpen(true);
  };
  const openPageSearch = () => openPopup("find");
  const openNewNote = () => openPopup("new");

  // The command palette's "New note" (/notes?new=1).
  useNewItemParam(openNewNote, true);

  const handleSelectPageFromSearch = (pageId: string) => {
    setIsPageSearchOpen(false);
    openPageById(pageId);
  };

  const handleCreatePageFromSearch = async (title: string) => {
    const normalizedTitle = normalizeNotePageTitle(title);
    if (!normalizedTitle || isCreatingPage) return;

    const existingPageId = notePageIdByTitle.get(normalizedTitle.toLocaleLowerCase());
    if (existingPageId) {
      handleSelectPageFromSearch(existingPageId);
      return;
    }

    setIsCreatingPage(true);
    try {
      const pageId = await createStarterPage(normalizedTitle, newNoteFolderId);
      setIsPageSearchOpen(false);
      openPageById(pageId, normalizedTitle);
    } finally {
      setIsCreatingPage(false);
    }
  };

  const handleCreateUntitled = async () => {
    if (isCreatingPage) return;
    setIsCreatingPage(true);
    try {
      // Titles are unique, so a second one is numbered.
      const pageId = await createNoteFromText("Untitled", "", newNoteFolderId);
      setIsPageSearchOpen(false);
      openPageById(pageId, "Untitled");
    } finally {
      setIsCreatingPage(false);
    }
  };

  // The popup keeps its results while it animates shut, then forgets the query.
  const searchTriggerRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (isPageSearchOpen || pageSearchQuery.length === 0) return;
    const timeoutId = window.setTimeout(() => setPageSearchQuery(""), SEARCH_POPUP_CLOSE_ANIMATION_MS);
    return () => window.clearTimeout(timeoutId);
  }, [isPageSearchOpen, pageSearchQuery]);

  // ─── Page peek ───────────────────────────────────────────────────────────
  const { peekTarget, openPeek, closePeek } = usePagePeek();

  // Whatever was open belongs to the note that was. The browser's Back and
  // Forward land here too, and don't go through `openPageById`.
  const [shownPageId, setShownPageId] = useState(selectedPageId);
  if (shownPageId !== selectedPageId) {
    setShownPageId(selectedPageId);
    setDeletingPageId(null);
    setIsPagesDrawerOpen(false);
    setIsOutlineOpen(false);
    closePeek();
  }

  const handlePeekPageReference = useCallback((title: string, rect: DOMRect) => {
    openPeek({ pageTitle: title, anchorRect: rect });
  }, [openPeek]);

  const handlePeekNavigate = useCallback((title: string) => {
    closePeek();
    const targetPageId = notePageIdByTitle.get(title.trim().toLocaleLowerCase());
    if (targetPageId) openPageById(targetPageId, title);
  }, [closePeek, notePageIdByTitle, openPageById]);

  const togglePageFavorite = useCallback((page: NormalizedNotePage) => {
    toggleNotePageFavorite(page.id, parseProperties(page.properties).favorite === true);
  }, []);

  // ─── Swipes from the screen's edges, on an open note ─────────────────────
  const { handleTouchStart, handleTouchEnd } = useEdgeSwipe(
    isPhone && !isDisplayingOverview && deletingPageId === null && !isPageSearchOpen && !layout.isPagesDrawerOpen && !layout.isOutlineOpen,
    {
      onSwipeLeft: () => setIsPagesDrawerOpen(true),
      onSwipeRight: () => {
        if (note?.isReady && note.lock !== "shut") setIsOutlineOpen(true);
      },
    },
  );

  const mainAction = { label: isCreatingPage ? "Creating…" : "New note", onClick: openNewNote, disabled: isCreatingPage };
  const isNoteReady = note?.isReady === true;
  const canUndo = isNoteReady && !note?.isReadOnly && undoState.canUndo;
  const canRedo = isNoteReady && !note?.isReadOnly && undoState.canRedo;

  const pagesPanel = (
    <NotesPagesPanel
      isLoading={isLoading}
      hasPages={allPages.length > 0}
      favoritePages={favoritePages}
      recentPages={recentAccessPages}
      folderTree={folders.tree}
      unfiledCount={folders.unfiled}
      folderPages={folderPages}
      onOpenFolder={openFolder}
      tagDirectory={tagDirectory}
      openTagKeys={layout.openTagKeys}
      sectionOpen={layout.pagesSectionOpen}
      selectedPageId={selectedPageId}
      areAllSectionsOpen={layout.areAllPagesSectionsOpen}
      onToggleAllSections={layout.toggleAllPagesSections}
      onToggleSection={layout.togglePagesSection}
      onToggleTag={layout.toggleTagGroup}
      onSelectPage={(pageId) => openPageById(pageId)}
      onSearch={openPageSearch}
    />
  );

  // The outline needs the margin beside a full-width note: more window when the
  // pages panel takes some. The button that opens it as a sheet goes when it fits.
  const outlineMarginClassName = layout.showDesktopPagesPanel ? "hidden min-[1310px]:block" : "hidden min-[1040px]:block";
  const outlineButtonClassName = layout.showDesktopPagesPanel ? "min-[1310px]:hidden" : "min-[1040px]:hidden";

  const getInk = (): InkAtCaret => note?.getInk() ?? { text: null, highlight: null };

  const barProps = (isPagesOpen: boolean, onTogglePages: () => void): NoteBarProps => ({
    pageId: selectedPageId ?? "",
    timestamp: note?.updatedTimestamp ?? null,
    showAbsoluteTime: absoluteTimeFor !== null && absoluteTimeFor === selectedPageId,
    onToggleTimestamp: () => setAbsoluteTimeFor((current) => (current === selectedPageId ? null : selectedPageId)),
    isFavorite: note?.isFavorite === true,
    text: note?.text ?? { font: null, textSize: null },
    onTextChange: (change) => note?.setText(change),
    folderId: allPages.find((page) => page.id === selectedPageId)?.folder_id ?? null,
    onMoveToFolder: moveOpenNote,
    isReadOnly: note?.isReadOnly === true,
    onToggleReadOnly: () => note?.toggleReadOnly(),
    onFind: () => note?.find(),
    getFolding: () => note?.getFolding() ?? { any: false, folded: false },
    onFoldAll: (folded) => note?.foldAll(folded),
    isReady: isNoteReady,
    lock: note?.lock ?? "none",
    onChangeLock: (task) => note?.changeLock(task),
    isPagesOpen,
    onTogglePages,
    onOpenOutline: () => setIsOutlineOpen(true),
    onToggleFavorite: () => note?.toggleFavorite(),
    onCopyDocument: (format) => { void note?.copyDocument(format); },
    getText: () => note?.asText() ?? "",
    onDelete: () => setDeletingPageId(selectedPageId),
    onUndo: () => note?.undo(),
    onRedo: () => note?.redo(),
    getInk,
    onInk: (kind, color) => note?.setInk(kind, color),
    canUndo,
    canRedo,
    path: (
      <NotesPageBreadcrumb
        stack={navStack.stack}
        currentTitle={currentPageTitle}
        onOpenList={() => goToList()}
        onOpenPage={openCrumb}
      />
    ),
    outlineButtonClassName,
  });

  return (
    <div
      className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-background"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {isDisplayingOverview ? (
        <>
          <AppHeader
            app={notesApp}
            mainAction={mainAction}
            mobileMenuItems={
              <>
                <DropdownMenuItem onClick={() => setIsManagePropertiesOpen(true)}>
                  <Columns3 aria-hidden />
                  Manage properties
                </DropdownMenuItem>
              </>
            }
            actions={
              <>
                <ManageTagsLink />
                <button type="button" onClick={() => setIsManagePropertiesOpen(true)} aria-label="Manage properties" title="Manage properties" className={HEADER_ACTION}>
                  <Columns3 className="size-[17px]" aria-hidden />
                  <span className="max-xl:hidden">Properties</span>
                </button>
                <Link href="/graph" aria-label="Graph" title="Graph" className={HEADER_ACTION}>
                  <Network className="size-[17px]" aria-hidden />
                  <span className="max-xl:hidden">Graph</span>
                </Link>
              </>
            }
          >
            <NotesListBar
              searchTriggerRef={searchTriggerRef}
              isSearchOpen={isPageSearchOpen}
              onOpenSearch={openPageSearch}
              tags={tagDirectory}
              selectedTagId={selectedTag?.id ?? null}
              onSelectTag={setSelectedTagId}
            />
          </AppHeader>
          <main className="skeleton-settle-in flex-1 overflow-x-hidden overflow-y-auto px-4 pt-2.5 pb-[var(--mobile-bottom-fab-clearance)] sm:px-6 sm:pt-4 sm:pb-12">
            <div className="mx-auto max-w-7xl">
              {isLoading ? null : <FolderBar folders={folders} place={place} onOpen={openFolder} />}
              <NotesOverview
                // Afresh for each folder: how far one was unrolled is nothing to the next.
                key={place ?? "all"}
                favoritePages={favoritesHere}
                recentPages={recentHere}
                selectedTag={selectedTag}
                isInFolder={place !== null}
                isLoading={isLoading || (isRecentStale && recentHere.length === 0)}
                recentHasMore={recentPages.length >= recentLimit}
                onLoadMoreRecent={loadMoreRecent}
                onSelectPage={(pageId) => openPageById(pageId)}
                onToggleFavorite={togglePageFavorite}
              />
            </div>
          </main>
          <ManagePropertiesDialog open={isManagePropertiesOpen} onOpenChange={setIsManagePropertiesOpen} />
        </>
      ) : (
        <>
          <AppHeader
            app={notesApp}
            phoneTitle="none"
            // Not `mainAction`: that floats one over the note on a phone, where
            // the tools and the pages drawer already are.
            actions={<MainButton action={mainAction} placement="desktop" />}
            phoneTools={
              <NoteTools
                key={selectedPageId}
                isReady={isNoteReady && note?.lock !== "shut"}
                isReadOnly={note?.isReadOnly === true && note.lock !== "shut"}
                onAllowEditing={() => note?.toggleReadOnly()}
                canUndo={canUndo}
                canRedo={canRedo}
                tagIds={note?.tagIds ?? []}
                onInsert={() => note?.insertBlock()}
                onLink={() => note?.startLink()}
                onChecklist={() => note?.toggleChecklist()}
                getInk={getInk}
                onInk={(kind, color) => note?.setInk(kind, color)}
                onTagIdsChange={(tagIds) => note?.setTagIds(tagIds)}
                onUndo={() => note?.undo()}
                onRedo={() => note?.redo()}
              />
            }
          />
          <NotePhoneBar {...barProps(layout.isPagesDrawerOpen, () => setIsPagesDrawerOpen(true))} />
          <NotesPagesDrawer open={layout.isPagesDrawerOpen} onOpenChange={setIsPagesDrawerOpen} onCreate={openNewNote}>
            {pagesPanel}
          </NotesPagesDrawer>

          <div className="flex min-h-0 flex-1">
            {layout.showDesktopPagesPanel ? (
              <aside aria-label="Notes" className="hidden w-[272px] shrink-0 overflow-y-auto overscroll-contain border-r border-border p-3 sm:block">
                {pagesPanel}
              </aside>
            ) : null}
            <main className="flex min-w-0 flex-1 flex-col">
              <NoteDesktopBar {...barProps(layout.showDesktopPagesPanel, () => layout.setShowDesktopPagesPanel(!layout.showDesktopPagesPanel))} />
              <div ref={noteScrollRef} data-note-scroller className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto pb-[calc(var(--app-bar-top)+var(--keyboard-inset,0px)+16px)] sm:pb-0">
                {selectedPageId ? (
                  <NotePageShell
                    key={selectedPageId}
                    pageId={selectedPageId}
                    notePageTitles={notePageTitles}
                    notePageEmojiByTitle={notePageEmojiByTitle}
                    notePageIdByTitle={notePageIdByTitle}
                    onNavigateToPage={openPageById}
                    onCloseDeleteDialog={() => setDeletingPageId(null)}
                    onDeleteSuccess={() => goToList()}
                    onPeekPageReference={handlePeekPageReference}
                    onStateChange={setReportedHandle}
                    onUndoStateChange={handleUndoStateChange}
                    scrollRef={noteScrollRef}
                    isOutlineOpen={layout.isOutlineOpen}
                    onOutlineOpenChange={setIsOutlineOpen}
                    outlineMarginClassName={outlineMarginClassName}
                  />
                ) : (
                  // On the way from the list: the address hasn't changed yet.
                  <div className="skeleton-late mx-auto max-w-[720px] pt-3.5 sm:pt-6">
                    <NotesEditorMainSkeleton />
                  </div>
                )}
              </div>
            </main>
          </div>
        </>
      )}

      <NotesPageSearchPopup
        purpose={popupPurpose}
        open={isPageSearchOpen}
        query={pageSearchQuery}
        titleToCreate={normalizedSearchQuery}
        filteredPages={filteredSearchPages}
        canCreatePage={canCreatePageFromSearch}
        isCreatingPage={isCreatingPage}
        anchorRef={searchTriggerRef}
        onOpenChange={setIsPageSearchOpen}
        onQueryChange={setPageSearchQuery}
        onSelectPage={handleSelectPageFromSearch}
        onCreatePage={handleCreatePageFromSearch}
        onCreateUntitled={handleCreateUntitled}
      />

      <AlertDialog open={deletingPageId !== null} onOpenChange={(open) => { if (!open) setDeletingPageId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move note to Trash?</AlertDialogTitle>
            <AlertDialogDescription>
              The note and its contents move to Trash. You can restore it from there, or delete it permanently later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              // The dialog can still be fading out over another note.
              onClick={() => { if (note?.pageId === deletingPageId) note?.deletePage(); }}
              destructive
            >
              Move to Trash
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {peekTarget && (
        <PagePeekPopover
          target={peekTarget}
          onClose={closePeek}
          onNavigate={handlePeekNavigate}
        />
      )}
    </div>
  );
}
