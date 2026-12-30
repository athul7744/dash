"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ExternalLink, Lock, X } from "lucide-react";
import { useQuery } from "@powersync/react";

import { SpriteIcon } from "@/components/notes/SpriteIcon";
import { TagPillStrip } from "@/components/tags/TagPillStrip";
import { isLocked } from "@/lib/notes/locked/content";
import { popoverPresence } from "@/lib/shared/motion";
import { useNoteBlocks } from "@/hooks/use-notes";
import { useEntityTags } from "@/hooks/use-entity-tags";
import type { Tag as TagRecord } from "@/lib/powersync/AppSchema";
import { ReadOnlyBlockRenderer } from "./ReadOnlyBlockRenderer";
import { menuBounds } from "./editor/menu-position";
import type { PeekTarget } from "./usePagePeek";
import { useAllTags } from "@/hooks/use-tags";

type PagePeekPage = {
  id: string;
  title: string;
  properties: string | null;
};

function parseProperties(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}

function usePageByTitle(title: string | null) {
  const query = title
    ? "SELECT id, title, properties FROM pages WHERE title = ? COLLATE NOCASE LIMIT 1"
    : "SELECT id, title, properties FROM pages WHERE 1 = 0";
  const args = title ? [title] : [];
  const { data = [], isLoading } = useQuery<PagePeekPage>(query, args);
  return { page: data[0] ?? null, isLoading };
}

export function PagePeekPopover({
  target,
  onClose,
  onNavigate,
}: {
  target: PeekTarget;
  onClose: () => void;
  onNavigate: (title: string) => void;
}) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const { page, isLoading: isLoadingPage } = usePageByTitle(target.pageTitle);
  const { blocks, isLoading: isLoadingBlocks } = useNoteBlocks(page?.id);
  const { tags: allTags } = useAllTags();

  const properties = useMemo(() => parseProperties(page?.properties ?? null), [page?.properties]);
  const emoji = (properties.emoji as string) ?? null;
  const pageId = page?.id;
  const pageTags = useEntityTags(useMemo(() => (pageId ? [pageId] : []), [pageId]));
  const resolvedTags = useMemo(() => {
    const tagIds = pageId ? pageTags.get(pageId) ?? [] : [];
    return tagIds
      .map((id) => allTags.find((t) => t.id === id))
      .filter(Boolean) as (TagRecord & { id: string; name: string; color: string })[];
  }, [pageId, pageTags, allTags]);


  // Position is derived from the anchor rect + viewport — compute it during
  // render (not via an effect that sets state) so it's ready on first paint.
  const position = useMemo(() => {
    const rect = target.anchorRect;
    if (typeof window === "undefined" || !rect) return null;
    const viewportWidth = window.innerWidth;
    // The window without the bars that cover it.
    const bounds = menuBounds();
    const viewportHeight = bounds.bottom - bounds.top;
    const popoverWidth = Math.min(400, viewportWidth - 32);
    const margin = 16;

    let left = rect.left;

    // Determine available space above and below the anchor
    const spaceBelow = bounds.bottom - rect.bottom - 8;
    const spaceAbove = rect.top - bounds.top - 8;

    // Pick direction with more room; cap between 280 and 70% of viewport
    const maxAvailable = Math.max(spaceBelow, spaceAbove);
    const maxHeight = Math.min(Math.max(maxAvailable, 160), viewportHeight * 0.7);

    let top: number;
    if (spaceBelow >= maxHeight || spaceBelow >= spaceAbove) {
      top = rect.bottom + 8;
    } else {
      top = rect.top - maxHeight - 8;
      if (top < bounds.top) top = bounds.top;
    }

    // Fit horizontally
    if (left + popoverWidth > viewportWidth - margin) {
      left = viewportWidth - popoverWidth - margin;
    }
    if (left < margin) left = margin;

    return { top, left, maxHeight };
  }, [target.anchorRect]);

  // Close on click outside
  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [onClose]);

  const reduce = useReducedMotion();

  const handleNavigate = useCallback(() => {
    onNavigate(target.pageTitle);
    onClose();
  }, [onNavigate, onClose, target.pageTitle]);

  const isLoading = isLoadingPage || isLoadingBlocks;

  return (
    <AnimatePresence>
    {position && (
    <motion.div
      ref={popoverRef}
      variants={reduce ? undefined : popoverPresence}
      initial={reduce ? false : "initial"}
      animate={reduce ? {} : "animate"}
      exit={reduce ? {} : "exit"}
      className="fixed z-50 w-[min(400px,calc(100vw-2rem))] flex flex-col rounded-[18px] border border-border bg-popover shadow-lg"
      style={{ top: position.top, left: position.left, maxHeight: position.maxHeight }}
      onPointerLeave={(e) => {
        // On desktop (mouse) only, close when pointer leaves the popover
        if (e.pointerType === "touch") return;
        const related = e.relatedTarget as HTMLElement | null;
        if (!related?.closest?.(".note-ref-token-page")) {
          onClose();
        }
      }}
    >
      {/* Header */}
      <div className="flex items-center gap-1 border-b border-border py-1.5 pr-1.5 pl-4">
        {emoji && <SpriteIcon name={emoji} size={18} className="shrink-0" />}
        <span className="mr-1 min-w-0 flex-1 truncate font-heading text-lg font-bold">
          {page?.title ?? target.pageTitle}
        </span>
        <button
          onClick={handleNavigate}
          className="flex size-11 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:size-8"
          title="Open note"
          aria-label="Open note"
        >
          <ExternalLink className="size-4" aria-hidden />
        </button>
        <button
          onClick={onClose}
          title="Close"
          aria-label="Close"
          className="flex size-11 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:size-8"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>

      {/* Tags */}
      {resolvedTags.length > 0 && (
        <div className="border-b border-border px-4 py-2">
          <TagPillStrip tags={resolvedTags} className="max-w-full" />
        </div>
      )}

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 text-sm">
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground" />
          </div>
        ) : !page ? (
          <p className="text-center text-muted-foreground py-4">Page not found</p>
        ) : isLocked(properties) ? (
          <p className="flex items-center justify-center gap-2 py-4 text-muted-foreground">
            <Lock className="size-4" aria-hidden />
            This note is locked
          </p>
        ) : blocks.length === 0 ? (
          <p className="text-center text-muted-foreground py-4">Empty page</p>
        ) : (
          <ReadOnlyBlockRenderer blocks={blocks} />
        )}
      </div>
    </motion.div>
    )}
    </AnimatePresence>
  );
}
