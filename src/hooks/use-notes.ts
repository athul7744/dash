"use client";

import { useQuery } from "@powersync/react";

import { preloadQuery, useCachedQuery } from "@/hooks/use-cached-query";
import { tagLinksQuery } from "@/hooks/use-entity-tags";
import { FOLDER_COUNTS, FOLDERS } from "@/hooks/use-folders";
import { ALL_PROPERTY_DEFINITIONS } from "@/hooks/use-property-definitions";
import { ALL_TAGS } from "@/hooks/use-tags";

import { refTypeSql } from "@/lib/links/links";
import type { AttachmentRecord, BlockRecord, PageRecord } from "@/lib/powersync/AppSchema";
import { db } from "@/lib/powersync/db";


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

const PAGE_QUERY = "SELECT id, user_id, title, properties, created_at, updated_at, folder_id FROM pages WHERE id = ? AND deleted_at IS NULL LIMIT 1";
const BLOCKS_QUERY = [
  "SELECT id, user_id, page_id, parent_block_id, type, content, sort_rank, updated_at",
  "FROM blocks",
  "WHERE page_id = ?",
  "ORDER BY sort_rank ASC",
].join(" ");
const ATTACHMENTS_QUERY = [
  "SELECT a.id, a.user_id, a.page_id, a.block_id, a.file_path, a.sync_state, a.mime_type, a.file_name",
  "FROM attachments a",
  "LEFT JOIN blocks b ON b.id = a.block_id",
  "WHERE a.page_id = ? OR (b.page_id = ? AND b.deleted_at IS NULL)",
  "ORDER BY a.id ASC",
].join(" ");

// In one read: taking a lock off changes all three at once, and seeing them one by
// one would draw an empty note in between. A page with encrypted text counts as
// locked whatever it says, since an older Dash can write its properties back.
export const LOCK_QUERY = `SELECT json_extract(p.properties, '$.encrypted') AS locked,
  (SELECT group_concat(id) FROM encrypted_items WHERE item_type = 'note' AND item_id = p.id) AS items,
  (SELECT count(*) FROM blocks WHERE page_id = p.id) AS blocks
FROM pages p WHERE p.id = ?`;

/** The longest a press waits for the note it opens. */
const PRELOAD_LIMIT_MS = 300;

/**
 * Reads all that an open note waits for before it draws. Call it before going to the
 * note: without it the old screen leaves first, and the page is empty in between.
 */
export async function preloadNote(pageId: string): Promise<void> {
  const reads: [string, string[]][] = [
    [PAGE_QUERY, [pageId]],
    [BLOCKS_QUERY, [pageId]],
    [LOCK_QUERY, [pageId]],
    [ATTACHMENTS_QUERY, [pageId, pageId]],
    [tagLinksQuery([pageId]), [pageId]],
    [ALL_TAGS, []],
    [ALL_PROPERTY_DEFINITIONS, []],
  ];
  await Promise.race([
    // A read that fails is made again by the note itself.
    Promise.allSettled(reads.map(([sql, params]) => preloadQuery(sql, params, (query, args) => db.getAll(query, args)))),
    new Promise((resolve) => setTimeout(resolve, PRELOAD_LIMIT_MS)),
  ]);
}

export function useNotePage(pageId?: string | null) {
  const { data, isLoading } = useCachedQuery<NotePageRow>(pageId ? PAGE_QUERY : EMPTY_PAGE_QUERY, pageId ? [pageId] : [], { keep: false });

  return {
    page: data[0] ?? null,
    isLoading
  };
}

export function useNoteBlocks(pageId?: string | null) {
  const { data, isLoading } = useCachedQuery<NoteBlockRow>(pageId ? BLOCKS_QUERY : EMPTY_BLOCKS_QUERY, pageId ? [pageId] : [], { keep: false });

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
  "SELECT id, user_id, title, properties, created_at, updated_at, folder_id",
  "FROM pages",
].join(" ");

const NOTE_PAGE_SELECT = [
  "SELECT id, user_id, title, properties, created_at, updated_at, folder_id,",
  "  (SELECT content FROM blocks WHERE page_id = pages.id AND parent_block_id IS NULL ORDER BY sort_rank ASC LIMIT 1) AS preview_content",
  "FROM pages",
].join(" ");

// Real note pages only: system-page kinds (bookmarks/quotes/…) store a `kind`.
// Excludes trashed pages (deleted_at set) so they only appear in /trash.
const NOTE_PAGE_WHERE = "WHERE json_extract(properties, '$.kind') IS NULL AND deleted_at IS NULL";

/** Narrows a list of notes to one tag, in the query, so a limit counts only what has it. */
const withTag = (tagId: string | null) => (tagId ? "AND id IN (SELECT entity_id FROM entity_tags WHERE tag_id = ?)" : "");

const recentPagesQuery = (tagId: string | null) => [NOTE_PAGE_SELECT, NOTE_PAGE_WHERE, withTag(tagId), "ORDER BY updated_at DESC, created_at DESC", "LIMIT ?"].join(" ");
const favoritePagesQuery = (tagId: string | null) => [
  NOTE_PAGE_SELECT,
  NOTE_PAGE_WHERE,
  "  AND json_extract(properties, '$.favorite') = 1",
  withTag(tagId),
  "ORDER BY updated_at DESC, created_at DESC",
].join(" ");

/**
 * The notes of a place in Notes: a folder with all the folders in it, the notes in
 * none (`unfiled`), or every note. A note can name a folder that another device has
 * deleted: it is in none.
 */
function inPlace(place: string | null): { sql: string; params: string[] } {
  if (place === null || place === "all") return { sql: "", params: [] };
  if (place === "unfiled") return { sql: "AND (pages.folder_id IS NULL OR pages.folder_id NOT IN (SELECT id FROM folders))", params: [] };
  // `UNION` drops repeats, so two folders inside each other still end.
  return {
    sql: "AND pages.folder_id IN (WITH RECURSIVE inside(id) AS (SELECT ? UNION SELECT folders.id FROM folders JOIN inside ON folders.parent_id = inside.id) SELECT id FROM inside)",
    params: [place],
  };
}

export type NoteTagCount = { id: string; name: string; color: string; count: number };

/** `CROSS JOIN` reads the notes first, so the tags come from the index alone. */
export const noteTagsQuery = (place: string | null) => `SELECT tags.id, COALESCE(NULLIF(TRIM(tags.name), ''), 'Tag') AS name, COALESCE(tags.color, 'slate') AS color, used.count
  FROM (SELECT entity_tags.tag_id, COUNT(*) AS count FROM pages CROSS JOIN entity_tags ON entity_tags.entity_id = pages.id
    WHERE json_extract(pages.properties, '$.kind') IS NULL AND pages.deleted_at IS NULL ${inPlace(place).sql} GROUP BY entity_tags.tag_id) AS used
  JOIN tags ON tags.id = used.tag_id
  ORDER BY used.count DESC, name COLLATE NOCASE`;

export const taggedPagesQuery = (place: string | null) => [NOTE_PAGE_COLUMNS, NOTE_PAGE_WHERE, withTag("?"), inPlace(place).sql, "ORDER BY title COLLATE NOCASE ASC, updated_at DESC, created_at DESC"].join(" ");
const ALL_PAGES_QUERY = [NOTE_PAGE_COLUMNS, NOTE_PAGE_WHERE, "ORDER BY title COLLATE NOCASE ASC, updated_at DESC, created_at DESC"].join(" ");

/** How many pages the list of notes loads at a time as you scroll. */
export const RECENT_PAGE_SIZE = 16;

/**
 * Reads what the list of notes draws, once the app is up. Later visits have what the
 * last one showed; without this the first would open on an empty page.
 */
export async function preloadNotesList(): Promise<void> {
  const pages = await db.getAll<NotePageRow>(ALL_PAGES_QUERY);
  // Before a first sync there are none yet, and "No notes yet" would show for a moment.
  if (pages.length === 0) return;
  const ids = pages.map((page) => page.id).sort();
  await Promise.all([
    preloadQuery(ALL_PAGES_QUERY, [], async () => pages),
    ...([
      [recentPagesQuery(null), [RECENT_PAGE_SIZE]],
      [favoritePagesQuery(null), []],
      [noteTagsQuery(null), []],
      [tagLinksQuery(ids), ids],
      [ALL_TAGS, []],
      [FOLDERS, []],
      [FOLDER_COUNTS, []],
    ] as [string, unknown[]][]).map(([sql, params]) => preloadQuery(sql, params, (query, args) => db.getAll(query, args))),
  ]);
}

export function useRecentNotePages(limit = 8, tagId: string | null = null) {
  const { data, isLoading } = useCachedQuery<NotePageRow>(recentPagesQuery(tagId), tagId ? [tagId, limit] : [limit]);

  return {
    pages: data,
    isLoading
  };
}

/** The tags on the notes of a place, most used first, each with how many have it. Off, it counts nothing on a write. */
export function useNoteTags(place: string | null, enabled: boolean): NoteTagCount[] {
  return useCachedQuery<NoteTagCount>(enabled ? noteTagsQuery(place) : "SELECT NULL AS id WHERE 0", enabled ? inPlace(place).params : []).data;
}

/** The notes of a place that have a tag, or null while there is no tag or its first answer is awaited. */
export function useTaggedNotePages(tagId: string | null, place: string | null): NotePageRow[] | null {
  const { data, isLoading, isStale } = useCachedQuery<NotePageRow>(tagId ? taggedPagesQuery(place) : EMPTY_PAGE_QUERY, tagId ? [tagId, ...inPlace(place).params] : []);
  return tagId && !isLoading && !(isStale && data.length === 0) ? data : null;
}

export function useFavoriteNotePages(tagId: string | null = null) {
  const { data, isLoading } = useCachedQuery<NotePageRow>(favoritePagesQuery(tagId), tagId ? [tagId] : []);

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
  const { data, isLoading } = useCachedQuery<NotePageRow>(ALL_PAGES_QUERY);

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
  const { data, isLoading } = useCachedQuery<NoteAttachmentRow>(pageId ? ATTACHMENTS_QUERY : EMPTY_ATTACHMENTS_QUERY, pageId ? [pageId, pageId] : [], { keep: false });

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