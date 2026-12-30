"use client";

import { useQuery } from "@powersync/react";

import { useCachedQuery } from "@/hooks/use-cached-query";

import { refTypeSql } from "@/lib/links/links";
import type { AttachmentRecord, BlockRecord, PageRecord } from "@/lib/powersync/AppSchema";


export type NotePageRow = PageRecord & { id: string; preview_content?: string | null };
export type NoteBlockRow = BlockRecord & { id: string };
export type NoteAttachmentRow = AttachmentRecord & { id: string };
export type LinkedNoteReferenceRow = {
  source_block_id: string;
  source_page_id: string;
  source_page_title: string | null;
  source_block_content: string | null;
  source_block_updated_at: string | null;
  source_page_properties: string | null;
};

const EMPTY_PAGE_QUERY = "SELECT id, user_id, title, properties, created_at, updated_at FROM pages WHERE 1 = 0";
const EMPTY_BLOCKS_QUERY = "SELECT id, user_id, page_id, parent_block_id, type, content, sort_rank, updated_at FROM blocks WHERE 1 = 0";
const EMPTY_ATTACHMENTS_QUERY = "SELECT id, user_id, page_id, block_id, file_path, sync_state, mime_type, file_name FROM attachments WHERE 1 = 0";
const EMPTY_LINKED_REFS_QUERY = [
  "SELECT DISTINCT",
  "  e.source_block_id AS source_block_id,",
  "  b.page_id AS source_page_id,",
  "  p.title AS source_page_title,",
  "  b.content AS source_block_content,",
  "  b.updated_at AS source_block_updated_at",
  "FROM edges e",
  "JOIN blocks b ON b.id = e.source_block_id",
  "JOIN pages p ON p.id = b.page_id",
  "WHERE 1 = 0",
].join(" ");

export function useNotePage(pageId?: string | null) {
  const query = pageId
    ? "SELECT id, user_id, title, properties, created_at, updated_at FROM pages WHERE id = ? AND deleted_at IS NULL LIMIT 1"
    : EMPTY_PAGE_QUERY;
  const args = pageId ? [pageId] : [];
  const { data = [], isLoading } = useQuery<NotePageRow>(query, args);

  return {
    page: data[0] ?? null,
    isLoading
  };
}

export function useNoteBlocks(pageId?: string | null) {
  const query = pageId
    ? [
        "SELECT id, user_id, page_id, parent_block_id, type, content, sort_rank, updated_at",
        "FROM blocks",
        "WHERE page_id = ?",
        "ORDER BY sort_rank ASC"
      ].join(" ")
    : EMPTY_BLOCKS_QUERY;
  const args = pageId ? [pageId] : [];
  const { data = [], isLoading } = useQuery<NoteBlockRow>(query, args);

  return {
    blocks: data,
    isLoading
  };
}


// The note-page SELECT list: page columns plus a `preview_content` correlated
// subquery (the first block's content). Shared by the recent/favorite/all
// queries so the subquery lives in one place.
/**
 * Page columns without the preview.
 *
 * The preview below reads a whole block's JSON per page, which is worth it for a
 * handful of cards and not for a list of every page in the vault.
 */
const NOTE_PAGE_COLUMNS = [
  "SELECT id, user_id, title, properties, created_at, updated_at",
  "FROM pages",
].join(" ");

const NOTE_PAGE_SELECT = [
  "SELECT id, user_id, title, properties, created_at, updated_at,",
  "  (SELECT content FROM blocks WHERE page_id = pages.id AND parent_block_id IS NULL ORDER BY sort_rank ASC LIMIT 1) AS preview_content",
  "FROM pages",
].join(" ");

// Real note pages only: system-page kinds (bookmarks/quotes/…) store a `kind`.
// Excludes trashed pages (deleted_at set) so they only appear in /trash.
const NOTE_PAGE_WHERE = "WHERE json_extract(properties, '$.kind') IS NULL AND deleted_at IS NULL";

export function useRecentNotePages(limit = 8) {
  const { data, isLoading } = useCachedQuery<NotePageRow>(
    [NOTE_PAGE_SELECT, NOTE_PAGE_WHERE, "ORDER BY updated_at DESC, created_at DESC", "LIMIT ?"].join(" "),
    [limit]
  );

  return {
    pages: data,
    isLoading
  };
}

export function useFavoriteNotePages() {
  const { data, isLoading } = useCachedQuery<NotePageRow>(
    [
      NOTE_PAGE_SELECT,
      NOTE_PAGE_WHERE,
      "  AND json_extract(properties, '$.favorite') = 1",
      "ORDER BY updated_at DESC, created_at DESC",
    ].join(" "),
  );

  return {
    pages: data,
    isLoading
  };
}

/**
 * Every page, for the things that only need to know a page exists — the wikilink
 * title index, the tag directory. No preview: this one is always mounted while
 * the notes workspace is, and pulling a block's JSON for every page in the vault
 * to build a summary nobody is looking at is the expensive half of opening
 * notes. Summaries come from `useAllNotePagesWithPreview`, on demand.
 */
export function useAllNotePages() {
  const { data, isLoading } = useCachedQuery<NotePageRow>(
    [NOTE_PAGE_COLUMNS, NOTE_PAGE_WHERE, "ORDER BY title COLLATE NOCASE ASC, updated_at DESC, created_at DESC"].join(" ")
  );

  return {
    pages: data,
    isLoading,
  };
}

/**
 * The same list with each page's summary, for the page-search popup — which
 * searches summaries and shows them, and is open a fraction of the time. Off
 * until `enabled`, so the cost lands when the popup opens rather than on every
 * visit to notes.
 */
export function useAllNotePagesWithPreview(enabled: boolean) {
  const { data = [] } = useQuery<NotePageRow>(
    enabled
      ? [NOTE_PAGE_SELECT, NOTE_PAGE_WHERE, "ORDER BY title COLLATE NOCASE ASC, updated_at DESC, created_at DESC"].join(" ")
      : EMPTY_PAGE_QUERY,
  );

  return { pages: data };
}

/**
 * Every file on a page: those added through the details rail (`page_id`) plus
 * those owned by a block in the page body, which is how inline images are stored.
 */
export function usePageAttachments(pageId?: string | null) {
  const query = pageId
    ? [
        "SELECT a.id, a.user_id, a.page_id, a.block_id, a.file_path, a.sync_state, a.mime_type, a.file_name",
        "FROM attachments a",
        "LEFT JOIN blocks b ON b.id = a.block_id",
        "WHERE a.page_id = ? OR (b.page_id = ? AND b.deleted_at IS NULL)",
        "ORDER BY a.id ASC",
      ].join(" ")
    : EMPTY_ATTACHMENTS_QUERY;
  const args = pageId ? [pageId, pageId] : [];
  const { data = [], isLoading } = useQuery<NoteAttachmentRow>(query, args);

  return {
    attachments: data,
    isLoading
  };
}

export function useLinkedNoteReferences(pageId?: string | null) {
  const query = pageId
    ? [
        "SELECT DISTINCT",
        "  e.source_block_id AS source_block_id,",
        "  b.page_id AS source_page_id,",
        "  p.title AS source_page_title,",
        "  p.properties AS source_page_properties,",
        "  b.content AS source_block_content,",
        "  b.updated_at AS source_block_updated_at",
        "FROM edges e",
        "JOIN blocks b ON b.id = e.source_block_id",
        "JOIN pages p ON p.id = b.page_id",
        // Note → note only (both legacy `page_ref` and id-bound `ref`). Cross-app
        // sources (tasks/bookmarks/…) are listed by the note foot, from `useBacklinks`.
        `WHERE ${refTypeSql("e")} AND e.target_id = ? AND json_extract(p.properties, '$.kind') IS NULL AND p.deleted_at IS NULL AND b.deleted_at IS NULL`,
        "ORDER BY b.updated_at DESC, e.source_block_id DESC",
      ].join(" ")
    : EMPTY_LINKED_REFS_QUERY;
  const args = pageId ? [pageId] : [];
  const { data = [], isLoading } = useQuery<LinkedNoteReferenceRow>(query, args);

  return {
    references: data,
    isLoading,
  };
}

export function useNotePageWithBlocks(pageId?: string | null) {
  const pageState = useNotePage(pageId);
  const blocksState = useNoteBlocks(pageId);

  return {
    page: pageState.page,
    blocks: blocksState.blocks,
    isLoading: pageState.isLoading || blocksState.isLoading
  };
}