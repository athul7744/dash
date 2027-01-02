"use client";

/**
 * Single-document editor mount for a notes page (the default editor). Reads the
 * block rows directly and renders one editor, independent of the legacy
 * per-block store. `?editor=legacy` opts back into the old editor during cutover.
 *
 * A single `useNoteBlocks` subscription lives here and is passed down, so the
 * editor is seeded from the already-loaded rows in one shot (no empty-build +
 * reconcile flash). We wait for the first load before mounting the inner editor
 * so it never initializes from an empty document.
 *
 * The live editor instance is reported up via `onEditorChange` so the page
 * chrome (undo/redo buttons) can drive the one native history timeline.
 */

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import type { Editor, Extensions } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";

import { NotesEditorBodySkeleton } from "@/components/notes/NotesPageSkeleton";
import { useNoteBlocks, type NoteBlockRow } from "@/hooks/use-notes";
import type { BlockPersisterConfig } from "@/lib/notes/editor/block-persister";

import { useSingleBlockEditor, type SingleBlockEditorHandlers } from "./useSingleBlockEditor";
import { BlockMenuLayer } from "./BlockMenuLayer";
import { LastLine } from "./LastLine";
import { LinkMenuLayer } from "./LinkMenuLayer";
import { TableToolbarLayer } from "./TableToolbarLayer";
import { TextToolbarLayer } from "./TextToolbarLayer";
import { SlashMenuLayer } from "./SlashMenuLayer";
import type { SlashScope } from "@/components/notes/NoteBlockEditorSlash";
import { RefMenuLayer } from "./RefMenuLayer";

const SURFACE_CLASS = "notes-reading pt-2";

export function SingleBlockEditor({
  pageId,
  blocks: givenBlocks,
  handlers,
  onEditorChange,
  autoFocus = false,
  enableSlash = true,
  slashScope = "all",
  debounceMs,
  ensurePage,
  deleteWhenEmpty,
  loadingFallback,
  animateEntrance = true,
  isReadOnly = false,
  extensions,
  save,
}: {
  pageId: string;
  /** The page's rows, loaded and live, from a parent that reads them anyway. Without them the editor reads its own. */
  blocks?: NoteBlockRow[];
  handlers?: SingleBlockEditorHandlers;
  onEditorChange?: (editor: Editor | null) => void;
  autoFocus?: boolean;
  /** Slash-command menu. On everywhere; the journal narrows it via `slashScope`. */
  enableSlash?: boolean;
  /** Which slash commands to offer; the journal uses "dates" (date actions only). */
  slashScope?: SlashScope;
  /** Save debounce; defaults to the persister's own default when omitted. */
  debounceMs?: number;
  /** Lazily create the page on first write (see BlockPersisterConfig.ensurePage). */
  ensurePage?: () => Promise<void>;
  /** Delete the page when the doc is emptied (see BlockPersisterConfig.deleteWhenEmpty). */
  deleteWhenEmpty?: boolean;
  /** Loading placeholder while blocks load; defaults to the full block-tree skeleton.
   * The journal passes a compact one so short entries don't cause layout shift. */
  loadingFallback?: ReactNode;
  /** Fade/slide the editor in on mount. Off for the journal, whose day-switching
   * remounts the editor constantly — the entrance would read as a jerky blink. */
  animateEntrance?: boolean;
  /** For a note its owner made read-only. */
  isReadOnly?: boolean;
  /**
   * The editor's schema. Passed in rather than imported so a route only ships the
   * list it needs — the journal's leaves out syntax highlighting.
   */
  extensions: Extensions;
  /** Where changes go instead of `blocks` (see BlockPersisterConfig.save). */
  save?: BlockPersisterConfig["save"];
}) {
  const own = useNoteBlocks(givenBlocks ? null : pageId);
  const blocks = givenBlocks ?? own.blocks;

  if (!givenBlocks && own.isLoading) {
    return <div className={SURFACE_CLASS}>{loadingFallback ?? <NotesEditorBodySkeleton />}</div>;
  }
  return <SingleBlockEditorInner key={pageId} pageId={pageId} blocks={blocks} handlers={handlers} onEditorChange={onEditorChange} autoFocus={autoFocus} enableSlash={enableSlash} slashScope={slashScope} debounceMs={debounceMs} ensurePage={ensurePage} deleteWhenEmpty={deleteWhenEmpty} animateEntrance={animateEntrance} isReadOnly={isReadOnly} extensions={extensions} save={save} />;
}

function SingleBlockEditorInner({
  pageId,
  blocks,
  handlers,
  onEditorChange,
  autoFocus,
  enableSlash,
  slashScope,
  debounceMs,
  ensurePage,
  deleteWhenEmpty,
  animateEntrance,
  isReadOnly,
  extensions,
  save,
}: {
  pageId: string;
  blocks: NoteBlockRow[];
  handlers?: SingleBlockEditorHandlers;
  onEditorChange?: (editor: Editor | null) => void;
  autoFocus?: boolean;
  enableSlash: boolean;
  slashScope: SlashScope;
  debounceMs?: number;
  ensurePage?: () => Promise<void>;
  deleteWhenEmpty?: boolean;
  animateEntrance: boolean;
  isReadOnly: boolean;
  extensions: Extensions;
  save?: BlockPersisterConfig["save"];
}) {
  const editor = useSingleBlockEditor({ pageId, blocks, handlers, autoFocus, debounceMs, ensurePage, deleteWhenEmpty, extensions, save });
  const surfaceRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    onEditorChange?.(editor);
    return () => onEditorChange?.(null);
  }, [editor, onEditorChange]);

  // Before the note is painted, so a read-only one never takes a tap meant for scrolling.
  useLayoutEffect(() => {
    editor?.setEditable(!isReadOnly, false);
  }, [editor, isReadOnly]);

  // The entrance animation applies a transform; keep it on an inner wrapper so
  // it never becomes the containing block for the `fixed`-positioned block menu.
  return (
    <div ref={surfaceRef} className={`group/note-editor relative ${SURFACE_CLASS}`}>
      <div className={animateEntrance ? "animate-fade-slide-in" : undefined}>
        <EditorContent editor={editor} />
        {isReadOnly ? null : <LastLine editor={editor} />}
      </div>
      {isReadOnly ? null : <BlockMenuLayer editor={editor} />}
      <LinkMenuLayer editor={editor} containerRef={surfaceRef} />
      {isReadOnly ? null : <TextToolbarLayer editor={editor} containerRef={surfaceRef} />}
      {isReadOnly ? null : <TableToolbarLayer editor={editor} containerRef={surfaceRef} />}
      {enableSlash && !isReadOnly ? <SlashMenuLayer editor={editor} containerRef={surfaceRef} scope={slashScope} /> : null}
      {isReadOnly ? null : <RefMenuLayer editor={editor} excludeId={pageId} />}
    </div>
  );
}
