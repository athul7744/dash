"use client";

/**
 * Reference autocomplete for any TipTap surface (the notes editor and the cards'
 * RefField). When the caret sits inside an open `[[…` token it lists matching
 * entities across every app, with keyboard nav (↑/↓/Enter/Tab/Esc) intercepted
 * ahead of ProseMirror via a capture-phase listener. Selecting inserts an
 * `entityRef` chip node bound to that entity's id.
 *
 * The menu is portalled to <body> and fixed-positioned at the caret, clamped to
 * the viewport — so it escapes card `overflow-hidden`, stacks above everything,
 * and never pushes the page wider. The five search queries live in the lazily
 * mounted `RefMenuResults` child, so they run only while the menu is open.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isValid, parseISO } from "date-fns";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/core";

import { getPageReferenceQuery } from "@/lib/notes/editor-document-helpers";
import { useEntitySearch, type EntitySearchResult } from "@/hooks/use-entity-search";
import { ensureJournalPage } from "@/hooks/use-journal";
import { EntityTile } from "@/components/shell/EntityTile";
import { ENTITY_REF_NODE_TYPE, REF_KIND_APP, REF_KIND_ICON } from "@/lib/links/tokens";
import { cn } from "@/lib/shared/utils";

import { AnchoredMenu, EDITOR_MENU_HEADING, EDITOR_MENU_ITEM, type MenuAnchor } from "./menu-position";

const MAX_RESULTS = 8;

export function RefMenuLayer({
  editor,
  excludeId,
}: {
  editor: Editor | null;
  /** Entity id to omit from results (the source itself — no self-links). */
  excludeId?: string | null;
}) {
  const [range, setRange] = useState<{ from: number; to: number } | null>(null);
  const [query, setQuery] = useState("");
  const [caret, setCaret] = useState<MenuAnchor | null>(null);

  const close = useCallback(() => {
    setRange(null);
    setCaret(null);
  }, []);

  // Recompute the [[ query + caret position (viewport coords) from editor state.
  const update = useCallback(() => {
    if (!editor) return;
    const q = getPageReferenceQuery(editor);
    if (!q) {
      close();
      return;
    }
    setRange({ from: q.from, to: q.to });
    setQuery(q.query);
    const coords = editor.view.coordsAtPos(editor.state.selection.from);
    setCaret({ left: coords.left, top: coords.top, bottom: coords.bottom });
  }, [editor, close]);

  // Detect the token as the user types. (Editor-scoped — cheap, always on.)
  useEffect(() => {
    if (!editor) return;
    editor.on("transaction", update);
    editor.on("focus", update);
    editor.on("blur", close);
    return () => {
      editor.off("transaction", update);
      editor.off("focus", update);
      editor.off("blur", close);
    };
  }, [editor, update, close]);

  // Re-anchor on scroll/resize (rAF-throttled) so the fixed menu follows the
  // caret. Only while a menu is open — otherwise every mounted field would add
  // window listeners that fire on every scroll. Keyed on the open flag (not the
  // range object, which is new each keystroke) so listeners aren't re-added.
  const menuOpen = range !== null;
  useEffect(() => {
    if (!menuOpen) return;
    let raf = 0;
    const onScrollOrResize = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        update();
      });
    };
    // capture:true catches scroll on any ancestor (scroll doesn't bubble).
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [menuOpen, update]);

  if (range === null || !caret || !editor) return null;

  return (
    <RefMenuResults editor={editor} range={range} query={query} caret={caret} excludeId={excludeId} onClose={close} />
  );
}

function RefMenuResults({
  editor,
  range,
  query,
  caret,
  excludeId,
  onClose,
}: {
  editor: Editor;
  range: { from: number; to: number };
  query: string;
  caret: MenuAnchor;
  excludeId?: string | null;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const indexRef = useRef(0);

  const results = useEntitySearch(query, excludeId);
  const matches = useMemo(() => results.slice(0, MAX_RESULTS), [results]);
  const matchesRef = useRef(matches);
  useEffect(() => {
    matchesRef.current = matches;
  }, [matches]);

  const safeIndex = matches.length === 0 ? 0 : Math.min(index, matches.length - 1);
  useEffect(() => {
    indexRef.current = safeIndex;
  }, [safeIndex]);
  useEffect(() => {
    itemRefs.current[safeIndex]?.scrollIntoView({ block: "nearest" });
  }, [safeIndex]);

  const insert = useCallback(
    (result: EntitySearchResult | undefined) => {
      if (!result) return;
      // A day's page is created on the way in: the reference resolves against a
      // real row, and until something is written the day has none. Fire and
      // forget — the chip carries the id either way, and the edge reconciles
      // when the block is saved.
      if (result.kind === "day" && result.sublabel) {
        const parsed = parseISO(result.sublabel);
        if (isValid(parsed)) void ensureJournalPage(parsed);
      }
      editor
        .chain()
        .focus()
        .insertContentAt({ from: range.from, to: range.to }, [
          { type: ENTITY_REF_NODE_TYPE, attrs: { kind: result.kind, id: result.id, label: result.label } },
          { type: "text", text: " " },
        ])
        .run();
      onClose();
    },
    [editor, range, onClose],
  );

  // Intercept nav keys before ProseMirror (capture phase).
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      const list = matchesRef.current;
      if (list.length === 0) return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        event.stopPropagation();
        setIndex((i) => (i + 1) % list.length);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        event.stopPropagation();
        setIndex((i) => (i - 1 + list.length) % list.length);
      } else if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        event.stopPropagation();
        insert(list[indexRef.current]);
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [onClose, insert]);

  if (typeof document === "undefined") return null;

  const menu = (
    <AnchoredMenu anchor={caret} data-ref-menu="true" maxHeight={384} className="z-[80] w-80 [scrollbar-width:none]">
      <div className={EDITOR_MENU_HEADING}>Link to</div>
      {matches.length === 0 ? (
        <div className="px-2 py-3 text-center text-sm text-muted-foreground">No matches found.</div>
      ) : (
        matches.map((result, i) => (
          <button
            key={`${result.kind}:${result.id}`}
            type="button"
            ref={(element) => {
              itemRefs.current[i] = element;
            }}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => setIndex(i)}
            onClick={() => insert(result)}
            className={cn(
              EDITOR_MENU_ITEM,
              i === safeIndex && "bg-accent",
            )}
          >
            <EntityTile app={REF_KIND_APP[result.kind]} icon={REF_KIND_ICON[result.kind]} size={26} className="rounded-lg" />
            <span className="min-w-0 flex-1 truncate font-medium">{result.label}</span>
            {result.sublabel ? (
              <span className="shrink-0 truncate max-w-[40%] text-xs text-muted-foreground">{result.sublabel}</span>
            ) : null}
          </button>
        ))
      )}
    </AnchoredMenu>
  );

  return createPortal(menu, document.body);
}
