"use client";

/**
 * Drives one Tiptap editor for a whole notes page from the PowerSync block rows.
 *
 * - Builds the editor once per page from `assembleDoc(rows)`.
 * - Every edit schedules a debounced save through `BlockDocumentPersister`.
 * - Incoming row changes reconcile into the open document (local-dirty
 *   precedence); flushes and disposes on page change / unmount.
 *
 * The component mounts this with `key={pageId}`, so a page switch remounts the
 * hook rather than mutating `pageId` in place.
 *
 * This is the minimal runnable mount: block chrome (drag handle, context menu),
 * slash commands, page-ref click/hover, block-clipboard paste, and the query
 * NodeView are layered on afterwards.
 */

import { useCallback, useEffect, useMemo, useRef } from "react";
import type { Editor } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";
import { useEditor } from "@tiptap/react";

import type { NoteBlockRow } from "@/hooks/use-notes";
import { useToast } from "@/components/toast/ToastProvider";
import { db } from "@/lib/powersync/db";
import { SQL_UTC_NOW_EXPRESSION } from "@/lib/shared/debounced-update";
import { logger } from "@/lib/shared/logger";

import { assembleDoc, type BlockDocumentRow } from "@/lib/notes/editor/block-document";
import { BlockDocumentPersister, type BlockPersisterConfig } from "@/lib/notes/editor/block-persister";
import type { Extensions } from "@tiptap/core";
import { STAMP_META } from "@/lib/notes/editor/block-id-plugin";
import { addLineAtCaret, arrowOut, splitBlock, tabKey, outdentBlock, mergeBlockBackward, mergeBlockForward, typeBelowBlock } from "@/lib/notes/editor/block-commands";
import { insertMarkdown, clipboardMarkdown, copiedText, insertBlockNodes, pasteUrlAsLink } from "@/lib/notes/editor/markdown-paste";
import { clipboardImageFiles, imageFilesFrom, insertImageFiles } from "@/lib/notes/editor/image-insert";
import { markdownFilesFrom } from "@/lib/notes/import/pick-markdown-files";
import { normalizeLogseqMarkdown } from "@/lib/notes/import/logseq-normalize";
import { getResolvedPageReferenceAtPosition } from "@/lib/notes/editor-document-helpers";

export type SingleBlockEditorHandlers = {
  notePageTitles: string[];
  notePageEmojiByTitle?: Record<string, string | null>;
  onOpenPageReference?: (title: string) => void;
  onPeekPageReference?: (title: string, rect: DOMRect) => void;
};

export function useSingleBlockEditor({
  pageId,
  blocks,
  handlers,
  autoFocus = false,
  debounceMs,
  ensurePage,
  deleteWhenEmpty = false,
  extensions,
  save,
}: {
  pageId: string;
  blocks: NoteBlockRow[];
  handlers?: SingleBlockEditorHandlers;
  autoFocus?: boolean;
  debounceMs?: number;
  ensurePage?: () => Promise<void>;
  deleteWhenEmpty?: boolean;
  /** The schema this editor runs on — see `extensions.ts` and `extensions-journal.ts`. */
  extensions: Extensions;
  save?: BlockPersisterConfig["save"];
}): Editor | null {
  const { toast } = useToast();
  const rows = useMemo(
    () =>
      blocks.map((block): BlockDocumentRow => ({
        id: block.id,
        parent_block_id: block.parent_block_id ?? null,
        sort_rank: block.sort_rank ?? "",
        type: block.type ?? "text",
        content: block.content ?? "{}",
      })),
    [blocks],
  );

  const liveRowsRef = useRef(rows);
  const editorRef = useRef<Editor | null>(null);
  const persisterRef = useRef<BlockDocumentPersister | null>(null);

  // Editor is created once per page; page-reference handlers read the latest
  // titles/callbacks through a ref so they never go stale.
  const handlersRef = useRef<SingleBlockEditorHandlers | undefined>(handlers);
  const ensurePageRef = useRef(ensurePage);
  const pointerTypeRef = useRef<"mouse" | "touch">("mouse");
  const peekTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    liveRowsRef.current = rows;
  });
  useEffect(() => {
    handlersRef.current = handlers;
  });
  useEffect(() => {
    ensurePageRef.current = ensurePage;
  });
  useEffect(() => () => {
    if (peekTimeoutRef.current) clearTimeout(peekTimeoutRef.current);
  }, []);

  // Resolve a page reference under a DOM node, but only if it points at a page
  // that exists (unknown [[titles]] stay inert plain text).
  const resolveRef = (view: EditorView, el: HTMLElement) => {
    const refSpan = el.closest?.(".note-ref-token-page") as HTMLElement | null;
    if (!refSpan) return null;
    const editor = editorRef.current;
    if (!editor) return null;
    const reference = getResolvedPageReferenceAtPosition(editor, view.posAtDOM(refSpan, 0));
    if (!reference) return null;
    const titles = handlersRef.current?.notePageTitles ?? [];
    const canOpen = titles.some((t) => t.localeCompare(reference.title, undefined, { sensitivity: "accent" }) === 0);
    if (!canOpen) return null;
    return { title: reference.title, rect: refSpan.getBoundingClientRect() };
  };

  // Initial content is captured once per mount (pageId is stable per mount).
  const initialContent = useMemo(
    () => assembleDoc(rows),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pageId],
  );

  const editor = useEditor({
    immediatelyRender: false,
    autofocus: autoFocus ? "end" : false,
    extensions,
    content: initialContent,
    editorProps: {
      // A note pins the heading of the part being read over its top edge.
      scrollThreshold: { top: 48, right: 0, bottom: 0, left: 0 },
      scrollMargin: { top: 56, right: 5, bottom: 5, left: 5 },
      attributes: {
        // pl-7 keeps root-block grips (positioned in the left margin) within the
        // reading column instead of off the viewport edge.
        class: "outline-none focus:outline-none pl-7",
        // No red grammar/spelling squiggles in the editor (matches the app-wide
        // spellcheck=false on <body>; contenteditable needs it set explicitly).
        spellcheck: "false",
      },
      // Structural keys are handled here, in the view's direct props, which
      // ProseMirror checks BEFORE any plugin keymap (base keymap, task-list /
      // blockquote ListKeymap). That ordering is essential: block-level exits
      // must beat the native list lift/joinBackward. Each command returns false
      // when it doesn't apply, so the key then falls through to those plugins.
      handleKeyDown(view, event) {
        const dispatch = view.dispatch.bind(view);
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.altKey) return addLineAtCaret(event.shiftKey ? "above" : "below")(view.state, dispatch);
        if (event.ctrlKey || event.metaKey || event.altKey) return false;
        if (event.key === "ArrowDown" && !event.shiftKey) return arrowOut("below", () => view.endOfTextblock("down"))(view.state, dispatch);
        if (event.key === "ArrowUp" && !event.shiftKey) return arrowOut("above", () => view.endOfTextblock("up"))(view.state, dispatch);
        if (event.key === "Enter" && !event.shiftKey) return splitBlock(view.state, dispatch);
        if (event.key === "Tab") return (event.shiftKey ? outdentBlock : tabKey)(view.state, dispatch);
        if (event.key === "Backspace" && !event.shiftKey) return mergeBlockBackward(view.state, dispatch);
        if (event.key === "Delete" && !event.shiftKey) return mergeBlockForward(view.state, dispatch);
        return false;
      },
      handleTextInput: (view, _from, _to, text) => typeBelowBlock(view.state, view.dispatch.bind(view), text),
      clipboardTextSerializer: copiedText,
      // Parse pasted raw markdown text into blocks. Rich HTML and non-markdown
      // text fall through to native paste (return false).
      handlePaste(view, event, slice) {
        // A clipboard holding only image files (a screenshot, a copied file)
        // becomes image blocks. Anything with text alongside keeps text handling.
        const images = clipboardImageFiles(event.clipboardData);
        if (images.length > 0) {
          event.preventDefault();
          void insertImageFiles(view, images, { onError: (message) => toast({ kind: "failed", message }) });
          return true;
        }
        // In code, "- x" and "# y" are code. The native paste keeps them as they are.
        if (view.state.selection.$from.parent.type.spec.code) return false;
        const markdown = clipboardMarkdown(event.clipboardData);
        if (markdown) {
          const inserted = insertMarkdown(view, markdown);
          if (inserted) event.preventDefault();
          return inserted;
        }
        // A pasted bare URL becomes a link (wrapping the selection, if any).
        const plain = event.clipboardData?.getData("text/plain") ?? "";
        if (pasteUrlAsLink(view, plain)) {
          event.preventDefault();
          return true;
        }
        // Whole blocks copied from a note.
        const blocks = slice.openStart === 0 && slice.content.firstChild?.type.name === "block";
        return blocks && insertBlockNodes(view, slice.content.toJSON());
      },
      // Dropped image files land where they were dropped. An internal node drag
      // (`moved`) and anything that isn't an image file are ProseMirror's job.
      handleDrop(view, event, _slice, moved) {
        if (moved) return false;
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;

        const images = imageFilesFrom(event.dataTransfer);
        if (images.length > 0) {
          event.preventDefault();
          void insertImageFiles(view, images, { at, onError: (message) => toast({ kind: "failed", message }) });
          return true;
        }

        // A dropped markdown file becomes blocks at the drop point. Its
        // frontmatter is stripped — a fragment dropped into an existing page has
        // no page-level metadata to carry.
        const notes = markdownFilesFrom(event.dataTransfer);
        if (notes.length > 0) {
          event.preventDefault();
          void (async () => {
            let position = at;
            for (const note of notes) {
              try {
                const { body } = normalizeLogseqMarkdown(await note.text());
                if (body && !insertMarkdown(view, body, position)) {
                  toast({ kind: "failed", message: `Couldn't add "${note.name}" here.` });
                }
              } catch {
                toast({ kind: "failed", message: `Couldn't read "${note.name}".` });
              }
              // Positions shift after the first insert; the rest follow the caret.
              position = undefined;
            }
          })();
          return true;
        }

        return false;
      },
      handleDOMEvents: {
        mousedown(view, event) {
          const target = event.target;
          if (!(target instanceof Element)) return false;
          const card = target.closest(".note-query-block, .note-link-embed, .note-entity-embed");
          if (card) {
            // ProseMirror would select the card and focus the note, which brings up the keyboard.
            // A control in it has its own press, and a finger on the rest of it types nothing.
            const control = target.closest('button, a, input, textarea, label, [role="button"], [contenteditable="true"]');
            if (control && card.contains(control)) return true;
            if (!window.matchMedia("(pointer: coarse)").matches) return false;
            event.preventDefault();
            return true;
          }
          if (!(target instanceof HTMLElement)) return false;
          // Suppress caret placement inside a live [[ref]] so the click opens it.
          if (resolveRef(view, target)) event.preventDefault();
          return false;
        },
        touchstart(view, event) {
          const target = event.target;
          if (!(target instanceof HTMLElement)) return false;
          const hit = resolveRef(view, target);
          if (!hit) return false;
          event.preventDefault();
          pointerTypeRef.current = "touch";
          handlersRef.current?.onPeekPageReference?.(hit.title, hit.rect);
          return true;
        },
        click(view, event) {
          const target = event.target;
          if (!(target instanceof HTMLElement)) return false;
          const hit = resolveRef(view, target);
          if (!hit) return false;
          event.preventDefault();
          // Touch shows the peek popover; mouse navigates straight through.
          if (pointerTypeRef.current === "touch" && handlersRef.current?.onPeekPageReference) {
            handlersRef.current.onPeekPageReference(hit.title, hit.rect);
          } else {
            handlersRef.current?.onOpenPageReference?.(hit.title);
          }
          return true;
        },
        mouseover(view, event) {
          if (pointerTypeRef.current === "touch") return false;
          const target = event.target;
          if (!(target instanceof HTMLElement)) return false;
          const hit = resolveRef(view, target);
          if (!hit) return false;
          if (peekTimeoutRef.current) clearTimeout(peekTimeoutRef.current);
          peekTimeoutRef.current = setTimeout(() => {
            handlersRef.current?.onPeekPageReference?.(hit.title, hit.rect);
          }, 350);
          return false;
        },
        mouseout(_view, event) {
          const target = event.target;
          if (target instanceof HTMLElement && target.closest?.(".note-ref-token-page") && peekTimeoutRef.current) {
            clearTimeout(peekTimeoutRef.current);
            peekTimeoutRef.current = null;
          }
          return false;
        },
      },
    },
  });

  // Baseline the current persister's snapshot from the editor's own
  // serialization + the live DB rows, so an unedited load never looks "dirty"
  // and every existing block is recognized (diffs to UPDATE, never a colliding
  // INSERT). Called both when the editor first arrives AND whenever a persister
  // is (re)created while the editor already exists (dev Fast Refresh / effect
  // re-runs) — a persister that never hydrates has an empty snapshot and would
  // INSERT every block on its next flush. Stable identity (reads only refs).
  const hydrate = useCallback(() => {
    const ed = editorRef.current;
    const persister = persisterRef.current;
    if (ed && persister) persister.hydrateFromDoc(ed.getJSON(), liveRowsRef.current);
  }, []);

  useEffect(() => {
    editorRef.current = editor;
    hydrate();
  }, [editor, hydrate]);

  // Persister lifecycle: create per page, flush + dispose on unmount.
  useEffect(() => {
    const persister = new BlockDocumentPersister(pageId, {
      getDoc: () => editorRef.current?.getJSON() ?? { type: "doc", content: [] },
      debounceMs,
      ensurePage: ensurePageRef.current ? () => ensurePageRef.current!() : undefined,
      deleteWhenEmpty,
      save,
      onPersisted: async () => {
        await db.execute(`UPDATE pages SET updated_at = ${SQL_UTC_NOW_EXPRESSION} WHERE id = ?`, [pageId]);
      },
    });
    persisterRef.current = persister;
    hydrate();
    return () => {
      persister.flush().catch((error) => logger.error("Failed to save a note on leaving it", error));
      persister.dispose();
      persisterRef.current = null;
    };
  }, [pageId, debounceMs, deleteWhenEmpty, hydrate, save]);

  // Schedule a debounced save on genuine edits only. Skip programmatic
  // transactions: the id-stamping pass (STAMP_META) and the remote-reconcile
  // replacement (addToHistory:false). Everything else — typing, grip-menu
  // actions — is a real edit and saves.
  useEffect(() => {
    if (!editor) return;
    const onUpdate = ({ transaction }: { transaction: { getMeta: (key: string) => unknown } }) => {
      if (transaction.getMeta(STAMP_META) || transaction.getMeta("addToHistory") === false) return;
      persisterRef.current?.markChanged();
    };
    editor.on("update", onUpdate);
    return () => {
      editor.off("update", onUpdate);
    };
  }, [editor]);

  // Reconcile remote row changes into the open document.
  useEffect(() => {
    if (editor && persisterRef.current) persisterRef.current.reconcileRemote(editor, rows);
  }, [editor, rows]);

  return editor;
}
