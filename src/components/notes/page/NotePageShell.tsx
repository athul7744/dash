"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Editor } from "@tiptap/core";

import {
  useLinkedNoteReferences,
  useNotePageWithBlocks,
  usePageAttachments,
  type NoteBlockRow,
} from "@/hooks/use-notes";
import { useBacklinks } from "@/hooks/use-links";
import { usePropertyDefinitions } from "@/hooks/use-property-definitions";
import { useLockedNote } from "@/hooks/use-locked-note";
import { usePlaceOnBack } from "@/hooks/use-kept-on-back";
import { useSettled } from "@/hooks/use-settled";
import { useSettledTimestamp } from "@/hooks/use-settled-timestamp";
import { useEntityTagsState, useOptimisticTagIds } from "@/hooks/use-entity-tags";

import { NoteFindBar } from "./NoteFindBar";
import { NoteFoot } from "./NoteFoot";
import { LINKED_FROM_ID, NoteOutlineMargin, NoteOutlineSheet, type OutlineTarget } from "./NoteOutline";
import { NotesEditorContent } from "./NotesEditorContent";
import { LockDialog, type LockTask } from "@/components/notes/locked/LockDialog";
import { LockedNoteGate } from "@/components/notes/locked/LockedNoteGate";
import { NoteStoreContext } from "@/components/notes/locked/note-store-context";
import { useToast } from "@/components/toast/ToastProvider";
import { NoteSectionBar } from "./NoteSectionBar";
import { EmptyState } from "@/components/shell/EmptyState";
import { NotesEditorMainSkeleton } from "@/components/notes/NotesPageSkeleton";
import type { InkAtCaret } from "@/components/notes/page/TextColorButton";
import { foldingIn, reveal, setAllFolded } from "@/lib/notes/editor/folding";
import type { InkColor, InkKind } from "@/lib/notes/editor/ink";
import { clearFormatting, inkAt, lookAt, openInsertMenu, setInk, setTextStyle, startLink, toggleChecklist, toggleLook, type TextLook } from "@/lib/notes/editor/note-tools";
import { readNoteText, type NoteText } from "@/lib/notes/note-text";
import { updateNotePageProperties } from "@/lib/notes/notes";
import { closeSession } from "@/lib/encryption/session";
import { NOTE_KEYS } from "@/lib/notes/locked/content";
import { PLAIN_NOTE } from "@/lib/notes/note-store";
import { setPageFolder } from "@/lib/notes/folders";
import { buildNoteBlockTree, flattenNoteBlockTree } from "@/lib/notes/notes-tree";
import { useNotePageActions, type CopyFormat } from "./useNotePageActions";
import { buildOutlineEntries, formatTimestampLabel, normalizePageEmoji, parseProperties, resolveNoteTags } from "./utils";
import { useAllTags } from "@/hooks/use-tags";
import { cn } from "@/lib/shared/utils";

// ─── Types ───────────────────────────────────────────────────────────────────

/** One open note. Mounted afresh for each page (`key`), so its drafts never cross over. */
export type NotePageShellProps = {
  pageId: string;
  notePageTitles: string[];
  notePageEmojiByTitle?: Record<string, string | null>;
  notePageIdByTitle: Map<string, string>;
  onNavigateToPage: (pageId: string, title?: string) => void;
  onCloseDeleteDialog: () => void;
  onDeleteSuccess: () => void;
  onPeekPageReference?: (title: string, rect: DOMRect) => void;
  onStateChange?: (handle: NotePageShellHandle) => void;
  onUndoStateChange?: (state: { canUndo: boolean; canRedo: boolean }) => void;
  /** What scrolls the note, for the outline to follow. */
  scrollRef: RefObject<HTMLDivElement | null>;
  isOutlineOpen: boolean;
  onOutlineOpenChange: (open: boolean) => void;
  /** Shows the outline in the margin once there is room beside the note. */
  outlineMarginClassName?: string;
};

// ─── Component ───────────────────────────────────────────────────────────────

export function NotePageShell({
  pageId,
  notePageTitles,
  notePageEmojiByTitle = {},
  notePageIdByTitle,
  onNavigateToPage,
  onCloseDeleteDialog,
  onDeleteSuccess,
  onPeekPageReference,
  onStateChange,
  onUndoStateChange,
  scrollRef,
  isOutlineOpen,
  onOutlineOpenChange,
  outlineMarginClassName,
}: NotePageShellProps) {
  const { toast } = useToast();
  // ─── Queries (gate rendering) ──────────────────────────────────────────────
  const { page, blocks: plainBlocks, isLoading: isLoadingRows } = useNotePageWithBlocks(pageId);
  const lock = useLockedNote(pageId);
  const { opened } = lock;
  const isShut = lock.isLocked && !opened;
  // Plain text on a locked page, from a device that didn't know, moves in when it opens.
  const selectedBlocks = opened ? opened.blocks : lock.isLocked ? NO_BLOCKS : plainBlocks;
  // A lock just taken off: the page says so before its blocks are read.
  const isLoadingPage = isLoadingRows || lock.isLoading || (!lock.isLocked && lock.blockCount > 0 && plainBlocks.length === 0);
  const store = opened?.store ?? PLAIN_NOTE;
  const [lockTask, setLockTask] = useState<LockTask | null>(null);
  const { attachments: fileRows, isLoading: isLoadingAttachments } = usePageAttachments(pageId);
  const { references: linkedReferences } = useLinkedNoteReferences(pageId);
  // Notes are left out: `linkedReferences` has them, with the text around each link.
  const backlinks = useBacklinks(pageId);
  const linkedItems = useMemo(() => backlinks.filter((item) => item.kind !== "note"), [backlinks]);
  const linkedCount = linkedReferences.length + linkedItems.length;
  const { isLoading: isLoadingPropertyDefs } = usePropertyDefinitions();
  const { tags: availableTags, isLoading: isLoadingTags } = useAllTags();

  // ─── Page-level derived state ──────────────────────────────────────────────
  const attachments = useMemo(() => (opened ? opened.note.describeFiles(fileRows) : fileRows), [opened, fileRows]);
  const hiddenProperties = opened?.content.properties;
  const pageProperties = useMemo<Record<string, unknown>>(
    () => ({ ...parseProperties(page?.properties ?? null), ...hiddenProperties }),
    [page?.properties, hiddenProperties]
  );
  const { tagIds: entityTags, isLoading: isLoadingPageTags } = useEntityTagsState(useMemo(() => [pageId], [pageId]));
  const pageTagIds = useMemo(() => entityTags.get(pageId) ?? [], [entityTags, pageId]);
  const pageTags = useMemo(
    () => resolveNoteTags(pageTagIds, availableTags),
    [pageTagIds, availableTags]
  );
  const pageEmoji = useMemo(
    () => normalizePageEmoji(pageProperties.emoji),
    [pageProperties.emoji]
  );
  const pageSummary = typeof pageProperties.summary === "string" ? pageProperties.summary : null;
  // Memoized so the forwarded shell handle keeps a stable identity across renders.
  const createdTimestamp = useMemo(() => formatTimestampLabel(page?.created_at ?? null), [page?.created_at]);

  // ─── Draft state ───────────────────────────────────────────────────────────
  const [pageTitleDraft, setPageTitleDraft] = useState("");
  const [pageTitleError, setPageTitleError] = useState<string | null>(null);
  const [pageEmojiDraft, setPageEmojiDraft] = useState<string | null | undefined>(undefined);
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false);
  const [summaryDraft, setSummaryDraft] = useState("");
  // Seeded from entity_tags via a stable joined key (resyncs on page switch and
  // when membership lands); the setter drives optimistic edits.
  const [selectedTagIdsDraft, setSelectedTagIdsDraft] = useOptimisticTagIds(pageTagIds);

  // ─── Drafts follow the saved page ──────────────────────────────────────────
  // During render, so the note never shows a frame without its title. A title or
  // summary changed elsewhere is taken up too, unless it is being typed here: an
  // old draft would be saved over the new one when its field closes.
  const [saved, setSaved] = useState<{ title: string; summary: string } | null>(null);
  const savedTitle = page?.title ?? "";
  const savedSummary = pageSummary ?? "";
  if (page && page.id === pageId && (saved?.title !== savedTitle || saved.summary !== savedSummary)) {
    setSaved({ title: savedTitle, summary: savedSummary });
    if (!saved || pageTitleDraft === saved.title) setPageTitleDraft(savedTitle);
    if (!saved || summaryDraft === saved.summary) setSummaryDraft(savedSummary);
  }

  // A locked note that shuts takes a summary still being typed with it.
  if (isShut && summaryDraft) setSummaryDraft("");

  // Both drafts stand in until the page has them, then give way.
  if (page && pageEmojiDraft !== undefined && pageEmojiDraft === pageEmoji) setPageEmojiDraft(undefined);
  const [readOnlyDraft, setReadOnlyDraft] = useState<boolean | undefined>(undefined);
  // `locked` means read-only: Dash 1.5 and 1.6 stored it so. A note locked with a password is `encrypted`.
  const isReadOnlySaved = pageProperties.locked === true;
  if (page && readOnlyDraft === isReadOnlySaved) setReadOnlyDraft(undefined);
  const isReadOnly = readOnlyDraft ?? isReadOnlySaved;
  const savedText = useMemo(() => readNoteText(pageProperties), [pageProperties]);
  const [textDraft, setTextDraft] = useState<NoteText | null>(null);
  if (page && textDraft && textDraft.font === savedText.font && textDraft.textSize === savedText.textSize) setTextDraft(null);
  const text = textDraft ?? savedText;

  // Counts the times find was asked for; 0 is closed.
  const [findAsked, setFindAsked] = useState(0);
  const openFind = useCallback(() => setFindAsked((times) => times + 1), []);
  const closeFind = useCallback(() => setFindAsked(0), []);

  // ─── Ordered blocks (read-only: outline, block count) ─────────
  // The single editor owns editing + undo; the shell only needs the page's
  // blocks in document order for the outline.
  const selectedBlockMap = useMemo(
    () => new Map(selectedBlocks.map((block) => [block.id, block])),
    [selectedBlocks],
  );
  const orderedVisibleBlockIds = useMemo(() => {
    const byRank = [...selectedBlocks].sort((a, b) => (a.sort_rank ?? "").localeCompare(b.sort_rank ?? ""));
    return flattenNoteBlockTree(buildNoteBlockTree(byRank));
  }, [selectedBlocks]);
  const displayBlocks = useMemo(
    () => orderedVisibleBlockIds.map((id) => selectedBlockMap.get(id)).filter(Boolean) as NoteBlockRow[],
    [orderedVisibleBlockIds, selectedBlockMap],
  );

  // ─── Single-document editor undo/redo ───────────────────────────────────────
  // Undo/redo is the single editor's ONE native ProseMirror history — both
  // Ctrl+Z and the toolbar buttons drive it, so they can't diverge.
  const [singleEditor, setSingleEditor] = useState<Editor | null>(null);
  const [singleUndo, setSingleUndo] = useState({ canUndo: false, canRedo: false });
  const singleEditorRef = useRef<Editor | null>(null);
  // Coming back from an article opened in this note finds it where it was.
  const placeRef = usePlaceOnBack(`note-${pageId}`, singleEditor);
  useEffect(() => {
    singleEditorRef.current = singleEditor;
  }, [singleEditor]);

  // Track the editor's history availability reactively (can().undo() is a plain
  // query, so recompute on every transaction).
  useEffect(() => {
    if (!singleEditor) return;
    const sync = () => {
      const next = { canUndo: singleEditor.can().undo(), canRedo: singleEditor.can().redo() };
      setSingleUndo((prev) => (prev.canUndo === next.canUndo && prev.canRedo === next.canRedo ? prev : next));
    };
    singleEditor.on("transaction", sync);
    return () => {
      singleEditor.off("transaction", sync);
    };
  }, [singleEditor]);

  const effectiveCanUndo = singleEditor ? singleUndo.canUndo : false;
  const effectiveCanRedo = singleEditor ? singleUndo.canRedo : false;

  const runUndo = useCallback(() => {
    singleEditorRef.current?.commands.undo();
  }, []);
  const runRedo = useCallback(() => {
    singleEditorRef.current?.commands.redo();
  }, []);

  // Whether the caret has ever been in this note. Until it has, the editor's
  // selection is only where the document happens to start, and a tool that
  // worked there would write above everything.
  const hasCaretRef = useRef(false);
  useEffect(() => {
    hasCaretRef.current = false;
    if (!singleEditor) return;
    const onFocus = () => {
      hasCaretRef.current = true;
    };
    singleEditor.on("focus", onFocus);
    return () => {
      singleEditor.off("focus", onFocus);
    };
  }, [singleEditor]);

  const runTool = useCallback((tool: (editor: Editor, atCaret: boolean) => void) => {
    const editor = singleEditorRef.current;
    if (editor) tool(editor, hasCaretRef.current);
  }, []);

  const goToOutlineTarget = useCallback((target: OutlineTarget) => {
    if (target === "top") {
      scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (target === "linked-from") {
      document.getElementById(LINKED_FROM_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const editor = singleEditorRef.current;
    if (!editor) return;
    let pos: number | null = null;
    editor.state.doc.descendants((node, p) => {
      if (pos !== null) return false;
      if (node.type.name === "block" && node.attrs.blockId === target.blockId) {
        pos = p;
        return false;
      }
      return true;
    });
    if (pos === null) return;
    reveal(editor.view, pos + 1);
    // Where there is a keyboard on the desk, the caret goes there too. On a phone
    // that would raise one over the heading just asked for.
    if (window.matchMedia("(min-width: 640px)").matches) {
      const chain = editor.chain().setTextSelection(pos + 2);
      (editor.isEditable ? chain.focus(null, { scrollIntoView: false }) : chain).run();
    }
    (editor.view.nodeDOM(pos) as HTMLElement | null)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [scrollRef]);

  // Propagate undo/redo availability to the parent (shell owns the store lifecycle).
  useEffect(() => {
    onUndoStateChange?.({ canUndo: effectiveCanUndo, canRedo: effectiveCanRedo });
  }, [effectiveCanUndo, effectiveCanRedo, onUndoStateChange]);

  // ─── Settled timestamp ─────────────────────────────────────────────────────
  const stableUpdatedTimestamp = useSettledTimestamp(page);

  // ─── Page actions ──────────────────────────────────────────────────────────
  const activePageEmoji = pageEmojiDraft !== undefined ? pageEmojiDraft : pageEmoji;

  const {
    commitPageTitleDraft,
    handleCopyDocument,
    noteAs,
    handleDeletePage,
    handleSelectPageEmoji,
    handleSummaryChange,
    handleTagIdsChange,
    handleToggleFavorite,
  } = useNotePageActions({
    selectedPageId: pageId,
    selectedPage: page,
    selectedPageProperties: pageProperties,
    selectedPageSummary: pageSummary,
    selectedPageTags: pageTags,
    pageTitleDraft,
    activePageEmoji,
    blocks: selectedBlocks,
    getEditor: () => singleEditorRef.current,
    setPageTitleDraft,
    setPageTitleError,
    setPageEmojiDraft,
    setIsEmojiPickerOpen,
    onCloseDeleteDialog,
    onDeleteSuccess,
    store,
  });

  // ─── Outline ───────────────────────────────────────────────────────────────
  const pageOutline = useMemo(
    () => buildOutlineEntries(displayBlocks),
    [displayBlocks]
  );

  // ─── Loading gate ──────────────────────────────────────────────────────────
  // Everything drawn at or above the text, so nothing is pushed down by a part that
  // comes late. Once only: these reads start over after each edit.
  const isSettled = useSettled(isLoadingPage || isLoadingPropertyDefs || isLoadingAttachments || isLoadingPageTags || isLoadingTags);
  const isReady = Boolean(page && page.id === pageId && isSettled);

  // ─── Global Ctrl+Z / Ctrl+Y keyboard shortcuts for page-level undo/redo ───
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // A read-only note's text can't take the focus, so every press would land here.
      if (!isReady || isReadOnly) return;

      const isUndo = (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key === "z";
      const isRedo = (e.ctrlKey || e.metaKey) && (e.key === "y" || (e.shiftKey && e.key === "z") || (e.shiftKey && e.key === "Z"));

      if (!isUndo && !isRedo) return;

      // If a Tiptap editor is focused and can handle undo/redo itself, let it
      const activeEl = document.activeElement;
      const prosemirror = activeEl?.closest(".ProseMirror");
      if (prosemirror) return; // Tiptap handles it

      e.preventDefault();
      if (isUndo) {
        runUndo();
      } else {
        runRedo();
      }
    };

    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [isReady, isReadOnly, runUndo, runRedo]);

  // Ctrl+F finds in the note, whose folded parts the browser's own find can't see.
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!isReady || isShut || event.shiftKey || event.altKey || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "f") return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      event.preventDefault();
      openFind();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [isReady, isShut, openFind]);

  const handleToggleReadOnly = () => {
    // A title half typed is saved before its field closes.
    if (!isReadOnly) void commitPageTitleDraft();
    setReadOnlyDraft(!isReadOnly);
    updateNotePageProperties(pageId, { locked: isReadOnly ? undefined : true });
  };

  const handleTextChange = (change: Partial<NoteText>) => {
    setTextDraft({ ...text, ...change });
    // The default isn't kept: a page without either is in the usual type.
    updateNotePageProperties(pageId, Object.fromEntries(Object.entries(change).map(([key, value]) => [key, value ?? undefined])));
  };

  const handleSelectedTagIdsChange = (nextTagIds: string[]) => {
    setSelectedTagIdsDraft(nextTagIds);
    handleTagIdsChange(nextTagIds);
  };

  // ─── What the bars around the note need ────────────────────────────────────
  // The parent draws the bars from this handle, held in its state. The actions
  // are new functions on every render, so they go through a ref: passed straight
  // in, they would give the handle a new identity each time and loop.
  const latestActionsRef = useRef({ handleToggleFavorite, handleCopyDocument, noteAs, handleDeletePage, handleSelectedTagIdsChange, handleToggleReadOnly, handleTextChange });
  useEffect(() => {
    latestActionsRef.current = { handleToggleFavorite, handleCopyDocument, noteAs, handleDeletePage, handleSelectedTagIdsChange, handleToggleReadOnly, handleTextChange };
  });

  const actions = useMemo(() => ({
    toggleFavorite: () => latestActionsRef.current.handleToggleFavorite(),
    copyDocument: (format: CopyFormat) => latestActionsRef.current.handleCopyDocument(format),
    asText: () => latestActionsRef.current.noteAs("text"),
    deletePage: () => latestActionsRef.current.handleDeletePage(),
    setTagIds: (tagIds: string[]) => latestActionsRef.current.handleSelectedTagIdsChange(tagIds),
    setText: (change: Partial<NoteText>) => latestActionsRef.current.handleTextChange(change),
    toggleReadOnly: () => latestActionsRef.current.handleToggleReadOnly(),
    find: openFind,
    getFolding: () => (singleEditorRef.current ? foldingIn(singleEditorRef.current.state) : { any: false, folded: false }),
    foldAll: (folded: boolean) => {
      if (singleEditorRef.current) setAllFolded(singleEditorRef.current.view, folded);
    },
    insertBlock: () => runTool(openInsertMenu),
    startLink: () => runTool(startLink),
    toggleChecklist: () => runTool(toggleChecklist),
    getInk: () => (singleEditorRef.current ? inkAt(singleEditorRef.current) : { text: null, highlight: null }),
    setInk: (kind: InkKind, color: InkColor | null) => runTool((editor, atCaret) => setInk(editor, atCaret, kind, color)),
    getLook: () => (singleEditorRef.current ? lookAt(singleEditorRef.current) : { marks: [], level: undefined }),
    toggleLook: (mark: string) => runTool((editor, atCaret) => toggleLook(editor, atCaret, mark)),
    setTextStyle: (level: number | null) => runTool((editor, atCaret) => setTextStyle(editor, level, atCaret)),
    clearFormatting: () => runTool(clearFormatting),
    undo: runUndo,
    redo: runRedo,
    changeLock: (task: LockTask | "close") => (task === "close" ? void closeSession(NOTE_KEYS) : setLockTask(task)),
  }), [runTool, runUndo, runRedo, openFind]);

  const isFavorite = pageProperties.favorite === true;
  const shellHandle = useMemo<NotePageShellHandle>(() => ({
    pageId,
    isReady,
    lock: opened ? "open" : isShut ? "shut" : "none",
    isFavorite,
    text,
    isReadOnly,
    title: pageTitleDraft,
    tagIds: selectedTagIdsDraft,
    updatedTimestamp: stableUpdatedTimestamp,
    ...actions,
  }), [pageId, isReady, opened, isShut, isFavorite, isReadOnly, text, pageTitleDraft, selectedTagIdsDraft, stableUpdatedTimestamp, actions]);

  useEffect(() => {
    onStateChange?.(shellHandle);
  }, [shellHandle, onStateChange]);

  const handleOpenPageReference = useCallback((title: string) => {
    const targetPageId = notePageIdByTitle.get(title.trim().toLocaleLowerCase());
    if (targetPageId) {
      onNavigateToPage(targetPageId, title.trim());
    }
  }, [notePageIdByTitle, onNavigateToPage]);

  // ─── Render ────────────────────────────────────────────────────────────────
  // The page isn't here: deleted, or not synced to this device yet. It takes the
  // place of this message if it arrives.
  if (!isLoadingPage && !page) {
    return (
      <div className="mx-auto max-w-[720px] px-4 py-10 sm:px-10">
        <EmptyState>This note isn&apos;t on this device.</EmptyState>
      </div>
    );
  }
  if (!isReady) {
    return (
      <div className={cn(NOTE_COLUMN, "skeleton-late")}>
        <NotesEditorMainSkeleton />
      </div>
    );
  }

  const title = pageTitleDraft || page!.title || "Untitled";

  const onReset = () => {
    // A note that was only about to be locked goes on, to a new password.
    if (!isShut) return setLockTask("lock");
    toast({ message: "Password reset. You can set a new one when you lock a note." });
    onDeleteSuccess();
  };
  const lockDialog = <LockDialog task={lockTask} pageId={pageId} note={opened?.note ?? null} onClose={() => setLockTask(null)} onForgot={() => setLockTask("reset")} onReset={onReset} />;

  if (isShut) {
    return (
      <>
        <div className={NOTE_COLUMN}>
          <LockedNoteGate title={title} emoji={activePageEmoji} tags={pageTags} isOpening={lock.isOpening} problem={lock.problem} onForgot={() => setLockTask("reset")} />
        </div>
        {lockDialog}
      </>
    );
  }

  return (
    <NoteStoreContext value={store}>
      {singleEditor && findAsked > 0 ? (
        <NoteFindBar editor={singleEditor} asked={findAsked} onClose={closeFind} />
      ) : (
        <NoteSectionBar scrollRef={scrollRef} />
      )}
      <div ref={placeRef} className={NOTE_COLUMN}>
        <NotesEditorContent
          // Another editor for each way of saving, never one that changes over.
          key={opened ? "locked" : "plain"}
          locked={opened}
          onOtherPassword={() => setLockTask("other")}
          pageId={pageId}
          blocks={selectedBlocks}
          attachments={attachments}
          pageProperties={pageProperties}
          text={text}
          isReadOnly={isReadOnly}
          selectedTagIdsDraft={selectedTagIdsDraft}
          titleDraft={pageTitleDraft}
          titleError={pageTitleError}
          summaryDraft={summaryDraft}
          emoji={activePageEmoji}
          isEmojiPickerOpen={isEmojiPickerOpen}
          notePageTitles={notePageTitles}
          notePageEmojiByTitle={notePageEmojiByTitle}
          onTitleChange={(value) => {
            setPageTitleDraft(value);
            setPageTitleError(null);
          }}
          onCommitTitle={commitPageTitleDraft}
          onSummaryChange={(value) => {
            setSummaryDraft(value);
            handleSummaryChange(value);
          }}
          onEmojiPickerOpenChange={setIsEmojiPickerOpen}
          onSelectEmoji={handleSelectPageEmoji}
          onSelectedTagIdsChange={handleSelectedTagIdsChange}
          folderId={page!.folder_id}
          onFolderChange={(folderId) => void setPageFolder(pageId, folderId).catch(() => toast({ message: "Couldn't move the note", kind: "failed" }))}
          onOpenPageReference={handleOpenPageReference}
          onPeekPageReference={onPeekPageReference}
          onSingleEditorChange={setSingleEditor}
          foot={
            // Under a note still loading, it would show first and then jump down.
            singleEditor ? (
              <NoteFoot
                pageId={pageId}
                title={page!.title ?? ""}
                pageProperties={pageProperties}
                linkedReferences={linkedReferences}
                linkedItems={linkedItems}
                attachments={attachments}
                isLoadingAttachments={isLoadingAttachments}
                createdAt={createdTimestamp?.absolute ?? null}
                blocks={displayBlocks}
                isReadOnly={isReadOnly}
                onOpenPage={onNavigateToPage}
              />
            ) : null
          }
        />
        <NoteOutlineMargin
          outline={pageOutline}
          linkedCount={linkedCount}
          onPick={goToOutlineTarget}
          scrollRef={scrollRef}
          className={outlineMarginClassName}
        />
      </div>
      <NoteOutlineSheet
        open={isOutlineOpen}
        onOpenChange={onOutlineOpenChange}
        title={title}
        outline={pageOutline}
        linkedCount={linkedCount}
        onPick={goToOutlineTarget}
      />
      {lockDialog}
    </NoteStoreContext>
  );
}

const NO_BLOCKS: NoteBlockRow[] = [];

/** The note at reading width, with a margin beside it for the outline where there is room. */
const NOTE_COLUMN =
  "mx-auto flex max-w-[1040px] items-start justify-center gap-[50px] pt-3.5 pb-10 sm:px-10 sm:pt-6 [&>:first-child]:w-full [&>:first-child]:max-w-[720px]";

/** What the bars around an open note show, and the actions their buttons run. */
export type NotePageShellHandle = {
  pageId: string;
  isReady: boolean;
  /** Whether it has a lock, and whether that is open now. */
  lock: "none" | "shut" | "open";
  isFavorite: boolean;
  /** Its own font and text size. */
  text: NoteText;
  isReadOnly: boolean;
  title: string;
  tagIds: string[];
  updatedTimestamp: { relative: string; absolute: string } | null;
  toggleFavorite: () => void;
  setText: (change: Partial<NoteText>) => void;
  toggleReadOnly: () => void;
  find: () => void;
  getFolding: () => { any: boolean; folded: boolean };
  foldAll: (folded: boolean) => void;
  copyDocument: (format: CopyFormat) => Promise<void>;
  /** The note as plain words, to share. */
  asText: () => string;
  deletePage: () => void;
  setTagIds: (tagIds: string[]) => void;
  insertBlock: () => void;
  startLink: () => void;
  toggleChecklist: () => void;
  getInk: () => InkAtCaret;
  setInk: (kind: InkKind, color: InkColor | null) => void;
  getLook: () => TextLook;
  toggleLook: (mark: string) => void;
  /** A heading's level, or null for plain text. */
  setTextStyle: (level: number | null) => void;
  clearFormatting: () => void;
  undo: () => void;
  redo: () => void;
  changeLock: (task: LockTask | "close") => void;
};
