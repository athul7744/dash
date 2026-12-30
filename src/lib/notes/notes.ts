import type { JSONContent } from "@tiptap/core";
import { LexoRank } from "lexorank";
import { v4 as uuidv4 } from "uuid";

import { reconcileEntityRefs, REF_TYPE_SQL, type TitleIndex } from "@/lib/links/links";
import { createNoteDocumentFromText, extractNoteText, normalizeNotePageTitle, serializeNoteDocument } from "@/lib/notes/notes-content";
import { decomposeDoc, stampBlockIds } from "@/lib/notes/editor/block-document";
import { diffBlocks } from "@/lib/notes/editor/block-diff";
import { linkMentionIn } from "@/lib/notes/mentions";
import { systemPageId, type SystemPageKind } from "@/lib/notes/system-pages";
import { setEntityTags } from "@/lib/tags/entity-tags";
import { db } from "@/lib/powersync/db";
import { getCurrentUserId } from "@/lib/shared/auth";
import { debouncedJsonEdit, debouncedUpdate, pendingJsonEdit, SQL_UTC_NOW_EXPRESSION } from "@/lib/shared/debounced-update";
import type { JsonValue } from "@/lib/shared/types";

/** Minimal interface for a DB execution context (transaction or db). */
interface DbContext {
  execute(sql: string, params?: unknown[]): Promise<unknown>;
  getAll<T>(sql: string, params?: unknown[]): Promise<T[]>;
}

const PAGE_META_DEBOUNCE_MS = 1_000;

export type { JsonValue } from "@/lib/shared/types";
export { normalizeNotePageTitle } from "@/lib/notes/notes-content";

export type NoteBlockInsert = {
  content: JsonValue;
  children?: NoteBlockInsert[];
};

interface CreatePageInput {
  id?: string;
  title?: string;
  properties?: Record<string, JsonValue>;
}

interface CreateBlockInput {
  id?: string;
  pageId: string;
  parentBlockId?: string | null;
  type?: string;
  content?: JsonValue;
  sortRank: string;
}

type NotePageTitleLookupRow = {
  id: string;
  title: string | null;
};


function toJson(value: JsonValue | undefined) {
  return JSON.stringify(value ?? {});
}

function toNullableOwner(ownerId?: string | null) {
  return ownerId ?? null;
}


function extractPlainText(value: JsonValue | undefined) {
  if (value === undefined) return "";

  return extractNoteText(value);
}

async function insertNoteBlocksImmediately(inputs: CreateBlockInput[]) {
  if (inputs.length === 0) {
    return [] as string[];
  }

  const userId = await getCurrentUserId();
  const now = new Date().toISOString();
  const blockIds = inputs.map((input) => input.id ?? uuidv4());
  const valuesSql = inputs.map(() => "(?, ?, ?, ?, ?, ?, ?, ?)").join(", ");
  const params = inputs.flatMap((input, index) => [
    blockIds[index],
    userId,
    input.pageId,
    toNullableOwner(input.parentBlockId),
    input.type ?? "text",
    (input.type && input.type !== "text") ? JSON.stringify(input.content) : serializeNoteDocument(input.content),
    input.sortRank,
    now,
  ]);
  const pageIds = [...new Set(inputs.map((input) => input.pageId))];

  await db.execute(
    `INSERT INTO blocks (id, user_id, page_id, parent_block_id, type, content, sort_rank, updated_at)
     VALUES ${valuesSql}`,
    params
  );

  await Promise.all(inputs.map((input, index) => reconcileNoteBlockEdges(blockIds[index], input.content)));
  // At once, not queued: a page just made is saved, so leaving must not warn about it.
  await db.execute(
    `UPDATE pages SET updated_at = ${SQL_UTC_NOW_EXPRESSION} WHERE id IN (${pageIds.map(() => "?").join(", ")})`,
    pageIds
  );

  return blockIds;
}


export async function reconcileNoteBlockEdges(
  blockId: string,
  content: JsonValue | undefined,
  ctx?: DbContext,
  titleIndex?: TitleIndex,
) {
  await reconcileEntityRefs(blockId, [extractPlainText(content)], ctx ?? db, titleIndex);
}

/** Save a block's text if it still reads `from`, with its links and its page's date. False when it changed meanwhile. */
async function replaceBlockContent(blockId: string, from: string, to: string): Promise<boolean> {
  return db.writeTransaction(async (tx) => {
    const [row] = await tx.getAll<{ page_id: string; content: string | null }>("SELECT page_id, content FROM blocks WHERE id = ?", [blockId]);
    if (row?.content !== from) return false;
    await tx.execute(`UPDATE blocks SET content = ?, updated_at = ${SQL_UTC_NOW_EXPRESSION} WHERE id = ?`, [to, blockId]);
    await reconcileNoteBlockEdges(blockId, JSON.parse(to), tx);
    await tx.execute(`UPDATE pages SET updated_at = ${SQL_UTC_NOW_EXPRESSION} WHERE id = ?`, [row.page_id]);
    return true;
  });
}

/** Make the first plain mention of `page` in a block a link to it. Null when it has none, or changed meanwhile. */
export async function linkNoteMention(blockId: string, page: { id: string; title: string }): Promise<{ before: string; after: string } | null> {
  const [row] = await db.getAll<{ content: string | null }>("SELECT content FROM blocks WHERE id = ?", [blockId]);
  const before = row?.content;
  const after = before ? linkMentionIn(before, page) : null;
  return before && after && (await replaceBlockContent(blockId, before, after)) ? { before, after } : null;
}

/** Undo that, unless the block has been edited since. */
export async function unlinkNoteMention(blockId: string, { before, after }: { before: string; after: string }): Promise<void> {
  await replaceBlockContent(blockId, after, before);
}

async function createNotePage(input: CreatePageInput = {}) {
  const normalizedTitle = normalizeNotePageTitle(input.title) || "Untitled";
  const existingPageId = await findNotePageIdByTitle(normalizedTitle);

  if (existingPageId) {
    throw new Error("A page with this title already exists.");
  }

  const pageId = input.id ?? uuidv4();
  const userId = await getCurrentUserId();
  const now = new Date().toISOString();

  await db.execute(
    `INSERT INTO pages (id, user_id, title, properties, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [pageId, userId, normalizedTitle, toJson(input.properties), now, now]
  );

  return pageId;
}

async function findNotePageIdByTitle(title: string, excludePageId?: string | null) {
  const normalizedTitle = normalizeNotePageTitle(title);
  if (!normalizedTitle) {
    return null;
  }

  const pageRows = await db.getAll<NotePageTitleLookupRow>("SELECT id, title FROM pages");
  const matchingPage = pageRows.find((page) => {
    if (excludePageId && page.id === excludePageId) {
      return false;
    }

    return normalizeNotePageTitle(page.title).toLocaleLowerCase() === normalizedTitle.toLocaleLowerCase();
  });

  return matchingPage?.id ?? null;
}

export async function isNotePageTitleAvailable(title: string, excludePageId?: string | null) {
  const existingPageId = await findNotePageIdByTitle(title, excludePageId);
  return existingPageId === null;
}

export function updateNotePageTitle(pageId: string, title: string) {
  debouncedUpdate(pageId, "title", title, "pages", PAGE_META_DEBOUNCE_MS);
}

/**
 * Change some of a page's properties; `undefined` removes one. Name only what
 * changed: the page's other properties are kept, unsaved edits to them included.
 */
export function updateNotePageProperties(pageId: string, changes: Record<string, JsonValue | undefined>) {
  for (const [key, value] of Object.entries(changes)) {
    debouncedJsonEdit(pageId, "properties", [key], value, "pages", PAGE_META_DEBOUNCE_MS);
  }
}

/** Set one custom property's value on a page; `undefined` takes the property off it. */
export function updateNotePageCustomValue(pageId: string, definitionId: string, value: JsonValue | undefined) {
  debouncedJsonEdit(pageId, "properties", ["custom", definitionId], value, "pages", PAGE_META_DEBOUNCE_MS);
}

/** Flip the star. `saved` is what the page's row says, which a press a moment ago can be ahead of. */
export function toggleNotePageFavorite(pageId: string, saved: boolean) {
  const pending = pendingJsonEdit(pageId, "properties", ["favorite"], "pages");
  updateNotePageProperties(pageId, { favorite: !(pending ? pending.value === true : saved) });
}

export async function deleteNotePage(pageId: string) {
  // One transaction so a mid-way failure can't leave orphaned blocks/edges/
  // attachments behind a still-present page (or vice versa).
  await db.writeTransaction(async (tx) => {
    await tx.execute(`DELETE FROM attachments WHERE block_id IN (SELECT id FROM blocks WHERE page_id = ?)`, [pageId]);
    await tx.execute(`DELETE FROM attachments WHERE page_id = ?`, [pageId]);
    await tx.execute(`DELETE FROM edges WHERE source_block_id IN (SELECT id FROM blocks WHERE page_id = ?)`, [pageId]);
    await tx.execute(`DELETE FROM edges WHERE target_id = ? AND ${REF_TYPE_SQL}`, [pageId]);
    await tx.execute(`DELETE FROM entity_tags WHERE entity_id = ?`, [pageId]);
    // Event occurrences logged against this note (they live on the events page,
    // keyed by content.subjectId — not caught by the page-scoped block delete
    // above). Literal SQL avoids a notes↔events import cycle.
    await tx.execute(
      `DELETE FROM blocks WHERE type = 'occurrence' AND json_extract(content, '$.subjectId') = ?`,
      [pageId],
    );
    await tx.execute(`DELETE FROM blocks WHERE page_id = ?`, [pageId]);
    await tx.execute(`DELETE FROM pages WHERE id = ?`, [pageId]);
  });
}

async function createNoteBlock(input: CreateBlockInput) {
  const [blockId] = await createNoteBlocks([input]);
  return blockId;
}

async function createNoteBlocks(inputs: CreateBlockInput[]) {
  return insertNoteBlocksImmediately(inputs);
}

export async function createStarterPage(title = "Untitled") {
  const pageId = await createNotePage({ title });
  await createNoteBlock({
    pageId,
    sortRank: LexoRank.middle().format(),
    type: "text",
    content: { type: "doc", content: [] },
  });
  return pageId;
}

/**
 * Create a note page seeded with a single text block containing `body`. Used by
 * the capture flow. Page titles are unique, so a colliding title gets a numeric
 * suffix (then a short random one as a last resort). Returns the new page id.
 */
export async function createNoteFromText(title: string, body: string): Promise<string> {
  const base = normalizeNotePageTitle(title) || "Untitled";
  let pageId: string | null = null;
  for (let attempt = 1; attempt <= 5 && !pageId; attempt++) {
    const candidate = attempt === 1 ? base : `${base} (${attempt})`;
    try {
      pageId = await createNotePage({ title: candidate });
    } catch {
      // Title already exists — try the next suffix.
    }
  }
  pageId ??= await createNotePage({ title: `${base} ${uuidv4().slice(0, 6)}` });

  await createNoteBlock({
    pageId,
    sortRank: LexoRank.middle().format(),
    type: "text",
    content: createNoteDocumentFromText(body),
  });
  return pageId;
}

/**
 * The `key` a system page was created under — a journal page's `yyyy-MM-dd`.
 *
 * `systemPageId` is a one-way uuidv5, so a page id can't be turned back into the
 * day it belongs to. A day reference carries the page id (an `edges` endpoint has
 * to be a real row), and opening one needs the date, so it reads it back.
 */
export async function systemPageKey(pageId: string): Promise<string | null> {
  const rows = await db.getAll<{ key: string | null }>(
    "SELECT json_extract(properties, '$.key') AS key FROM pages WHERE id = ? LIMIT 1",
    [pageId],
  );
  return rows[0]?.key ?? null;
}

/**
 * Idempotently create a feature-owned "system page" (see system-pages.ts) with a
 * single empty starter block. Located/created by its deterministic id, so the
 * title-uniqueness guard in createNotePage is bypassed. Returns the page id.
 */
export async function ensureSystemPage(params: {
  kind: SystemPageKind;
  key: string;
  title: string;
  /**
   * Seed an empty starter block. Set false for surfaces that create the page
   * lazily and let the editor persist the first block itself (the journal), so
   * an opened-but-never-typed page leaves no empty block to orphan.
   */
  createStarterBlock?: boolean;
}) {
  const userId = await getCurrentUserId();
  const pageId = systemPageId(userId, params.kind, params.key);

  const existing = await db.getAll<{ id: string }>("SELECT id FROM pages WHERE id = ? LIMIT 1", [pageId]);
  if (existing.length > 0) {
    return pageId;
  }

  const now = new Date().toISOString();
  await db.execute(
    `INSERT INTO pages (id, user_id, title, properties, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      pageId,
      userId,
      normalizeNotePageTitle(params.title) || "Untitled",
      JSON.stringify({ kind: params.kind, key: params.key }),
      now,
      now,
    ]
  );
  if (params.createStarterBlock !== false) {
    await createNoteBlock({
      pageId,
      sortRank: LexoRank.middle().format(),
      type: "text",
      content: { type: "doc", content: [] },
    });
  }

  return pageId;
}

/**
 * A sort rank after the last block of `type` on a page — where an appended
 * feature block goes (a bookmark, a quote, an event, a highlight). One copy:
 * each of those features had its own, and four identical queries are four places
 * to get the rank rule wrong.
 */
export async function nextSortRank(pageId: string, type: string): Promise<string> {
  const last = await db.getOptional<{ sort_rank: string }>(
    "SELECT sort_rank FROM blocks WHERE page_id = ? AND type = ? ORDER BY sort_rank DESC LIMIT 1",
    [pageId, type],
  );
  if (!last?.sort_rank) return LexoRank.middle().format();
  try {
    return LexoRank.parse(last.sort_rank).genNext().format();
  } catch {
    return LexoRank.middle().format();
  }
}
/**
 * Create a page whose body is a whole block document — the write the markdown
 * importer needs, and the one nothing outside the editor could do.
 *
 * The ranks come from `diffBlocks` against an empty snapshot, which is the same
 * code the editor's persister uses, so nesting and sibling order match what the
 * editor would have produced. Page, blocks, edges and tags all land in ONE
 * transaction: a half-written page is worse than a skipped one.
 *
 * Unlike `createNotePage` this does **not** check the title for uniqueness. Bulk
 * callers allocate titles up front against a single prefetch (see the import's
 * `createTitleAllocator`); re-checking per page would mean a full table scan each
 * time and a throw the caller can no longer act on.
 */
export async function createNotePageFromBlockNodes(input: {
  id?: string;
  title: string;
  blockNodes: JSONContent[];
  properties?: Record<string, JsonValue>;
  tagIds?: string[];
  createdAt?: string;
  updatedAt?: string;
  /**
   * Skip link reconciliation for these blocks.
   *
   * For a caller that reconciles afterwards against a prebuilt title index — a
   * bulk import, where every `[[link]]` to a page written later would be dropped
   * here anyway. `reconcileEntityRefs` reads every page title per call, so doing
   * it per block inside the write lock is the expensive half of a large import
   * and the second pass replaces its edges regardless.
   */
  deferEdges?: boolean;
}): Promise<string> {
  const pageId = input.id ?? uuidv4();
  const userId = await getCurrentUserId();
  const now = new Date().toISOString();
  const createdAt = input.createdAt ?? now;
  const updatedAt = input.updatedAt ?? now;

  const { writes } = diffBlocks(
    decomposeDoc({ type: "doc", content: stampBlockIds(input.blockNodes) }),
    new Map(),
  );

  await db.writeTransaction(async (tx) => {
    await tx.execute(
      `INSERT INTO pages (id, user_id, title, properties, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [pageId, userId, normalizeNotePageTitle(input.title) || "Untitled", toJson(input.properties), createdAt, updatedAt],
    );

    for (const write of writes) {
      if (write.op !== "insert") continue;
      const { blockId, parentId, type, content, sortRank } = write.row;
      await tx.execute(
        `INSERT INTO blocks (id, user_id, page_id, parent_block_id, type, content, sort_rank, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [blockId, userId, pageId, parentId, type, content, sortRank, updatedAt],
      );
      if (!input.deferEdges) await reconcileNoteBlockEdges(blockId, JSON.parse(content) as JsonValue, tx);
    }

    if (input.tagIds && input.tagIds.length > 0) {
      await setEntityTags(pageId, "note", input.tagIds, tx);
    }
  });

  return pageId;
}
