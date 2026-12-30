/** Puts a lock on a note, and takes it off. */

import { deleteItems, insertSealedItem, sealItem } from "@/lib/encryption/items";
import { clearRememberedQueries } from "@/hooks/use-cached-query";
import { stopSavingBlocks } from "@/lib/notes/editor/block-persister";
import { reconcileNoteBlockEdges, type JsonValue } from "@/lib/notes/notes";
import { normalizeNoteDocument } from "@/lib/notes/notes-content";
import { db } from "@/lib/powersync/db";
import { eraseDeleted, overwriteDeleted } from "@/lib/powersync/erase";
import { requireServerTable } from "@/lib/powersync/server-tables";
import { forgetNoteText } from "@/lib/search/search-index";
import { getCurrentUserId } from "@/lib/shared/auth";
import { flushUpdate, SQL_UTC_NOW_EXPRESSION } from "@/lib/shared/debounced-update";
import { logger as log } from "@/lib/shared/logger";
import { dropBlobPreview } from "@/lib/storage/blob-preview";
import { fileBytes } from "@/lib/storage/attachment-sync";
import { discardStoredBytes, insertAttachmentRow, purgeFiles, storeFileBytes, type StoredBytes } from "@/lib/storage/attachments";

import { isLocked, NOTE_ITEM, parentsFirst, parsePageProperties, renameFiles, splitProperties, unusedFiles, type LockedBlock, type LockedContent } from "./content";
import { openSealedFile, sealPlainFiles, type NoteKey, type PlainFile } from "./files";
import type { LockedNote } from "./open-note";

/** Something the user can put right, in words to show as they are. */
export class LockProblem extends Error {}

const CHANGED = "The note changed while its lock was being removed. Try again.";
const FILE_ELSEWHERE = "A file in this note isn't on this device yet. Go online, wait for it to load, then try again.";

type Database = typeof db;
type Context = Pick<Database, "execute" | "getAll">;

const list = (ids: readonly unknown[]) => ids.map(() => "?").join(", ");

interface NoteRows {
  title: string;
  properties: string;
  blocks: LockedBlock[];
  files: PlainFile[];
}

async function readNote(pageId: string, ctx: Context): Promise<NoteRows> {
  const [page] = await ctx.getAll<{ title: string | null; properties: string | null }>("SELECT title, properties FROM pages WHERE id = ?", [pageId]);
  if (!page) throw new LockProblem("This note isn't on this device any more.");
  return {
    title: page.title ?? "",
    properties: page.properties ?? "{}",
    blocks: await ctx.getAll<LockedBlock>("SELECT id, parent_block_id, type, content, sort_rank FROM blocks WHERE page_id = ? ORDER BY sort_rank, id", [pageId]),
    files: await ctx.getAll<PlainFile>(
      "SELECT id, file_path, file_name, mime_type, block_id FROM attachments WHERE page_id = ? OR block_id IN (SELECT id FROM blocks WHERE page_id = ?) ORDER BY id",
      [pageId, pageId],
    ),
  };
}

/**
 * Encrypts a note and removes every plain copy this device can reach. Resolves to
 * false when the note is locked but old copies may still be in the database file.
 */
export async function lockNote(pageId: string, key: NoteKey, database: Database = db): Promise<boolean> {
  await requireServerTable("encryption_keys");
  await requireServerTable("encrypted_items");
  const resume = await stopSavingBlocks(pageId);
  const stored: StoredBytes[] = [];
  let before: NoteRows;
  try {
    await flushUpdate(pageId, "pages");
    before = await readNote(pageId, database);
    // Another device got there first. Its text would end up beside an empty one.
    if (isLocked(parsePageProperties(before.properties))) throw new LockProblem("This note is locked already.");
    const files = await sealPlainFiles(pageId, before.files, key);
    const sealedFiles = files.flatMap((file) => file ?? []);
    stored.push(...sealedFiles.map((file) => file.stored));
    if (sealedFiles.length < files.length) throw new LockProblem(FILE_ELSEWHERE);

    const { visible, hidden } = splitProperties(parsePageProperties(before.properties));
    const content: LockedContent = {
      ...renameFiles({ blocks: before.blocks, properties: hidden }, new Map(sealedFiles.map(({ from, file }) => [from.id, file.id]))),
      files: sealedFiles.map(({ file }) => file),
    };
    const sealed = await sealItem(NOTE_ITEM, pageId, key.id, key.key, content);

    await overwriteDeleted(database);
    await database.writeTransaction(async (tx) => {
      // Sync can have changed the note while it was being encrypted.
      if (JSON.stringify(await readNote(pageId, tx)) !== JSON.stringify(before)) throw new LockProblem("The note changed while it was being locked. Try again.");
      const blockIds = before.blocks.map((block) => block.id);
      const fileIds = before.files.map((file) => file.id);
      await scrubQueue(pageId, blockIds, fileIds, tx);
      await insertSealedItem(sealed, [], tx);
      await tx.execute("UPDATE pages SET properties = ?, updated_at = " + SQL_UTC_NOW_EXPRESSION + " WHERE id = ?", [JSON.stringify({ ...visible, encrypted: true }), pageId]);
      await tx.execute(`DELETE FROM edges WHERE source_block_id IN (${list(blockIds)})`, blockIds);
      await tx.execute(`DELETE FROM attachments WHERE id IN (${list(fileIds)})`, fileIds);
      await tx.execute(`DELETE FROM blocks WHERE id IN (${list(blockIds)})`, blockIds);
      for (const file of stored) await insertAttachmentRow(file, tx);
    });
  } catch (error) {
    resume();
    await Promise.all(stored.map((file) => discardStoredBytes(file)));
    throw error;
  }

  void purgeFiles(before.files);
  // Shown from memory until their note closes, which this one just did.
  for (const file of stored) dropBlobPreview(file.id);
  clearRememberedQueries();
  try {
    await forgetNoteText(pageId);
  } catch (error) {
    log.warn("Couldn't take a locked note's words out of the search index", error);
    return false;
  }
  return eraseDeleted(database);
}

/**
 * Takes the note's words out of the changes that wait to be uploaded, and out of
 * those the server refused. On a device that never syncs that queue only grows, so
 * it holds every version of the note ever written. The deletes that follow are new
 * entries, and still go up.
 */
async function scrubQueue(pageId: string, blockIds: string[], fileIds: string[], tx: Context): Promise<void> {
  const ofPage = async (table: string) =>
    (await tx.getAll<{ id: string }>(`SELECT DISTINCT json_extract(data, '$.id') AS id FROM ps_crud WHERE json_extract(data, '$.type') = ? AND json_extract(data, '$.data.page_id') = ?`, [table, pageId])).map((row) => row.id);
  // What is gone from here has a delete waiting after it. Its edits don't say which
  // note they were in, and are of no use to any.
  for (const table of ["blocks", "attachments", "edges"]) {
    await tx.execute(`DELETE FROM ps_crud WHERE json_extract(data, '$.type') = ? AND json_extract(data, '$.op') != 'DELETE' AND json_extract(data, '$.id') NOT IN (SELECT id FROM ${table})`, [table]);
  }

  const blocks = JSON.stringify([...new Set([...blockIds, ...(await ofPage("blocks"))])]);
  const files = JSON.stringify([...new Set([...fileIds, ...(await ofPage("attachments"))])]);
  const inList = "IN (SELECT value FROM json_each(?))";

  // Links first: they are found through what the queue says of them.
  const links = JSON.stringify(
    (
      await tx.getAll<{ id: string }>(
        `SELECT id FROM edges WHERE source_block_id ${inList}
         UNION SELECT json_extract(data, '$.id') FROM ps_crud WHERE json_extract(data, '$.type') = 'edges' AND json_extract(data, '$.data.source_block_id') ${inList}`,
        [blocks, blocks],
      )
    ).map((row) => row.id),
  );
  for (const [table, ids] of [["blocks", blocks], ["attachments", files], ["edges", links]]) {
    await tx.execute(`DELETE FROM ps_crud WHERE json_extract(data, '$.type') = ? AND json_extract(data, '$.op') != 'DELETE' AND json_extract(data, '$.id') ${inList}`, [table, ids]);
    await tx.execute(`DELETE FROM rejected_uploads WHERE table_name = ? AND (row_id ${inList} OR json_extract(data, '$.page_id') = ? OR json_extract(data, '$.source_block_id') ${inList})`, [table, ids, pageId, blocks]);
  }

  const pageEdits = await tx.getAll<{ id: number; data: string }>("SELECT id, data FROM ps_crud WHERE json_extract(data, '$.type') = 'pages' AND json_extract(data, '$.id') = ? AND json_extract(data, '$.data.properties') IS NOT NULL", [pageId]);
  for (const edit of pageEdits) {
    const entry = JSON.parse(edit.data) as { data: { properties: unknown } };
    entry.data.properties = JSON.stringify(splitProperties(parsePageProperties(entry.data.properties)).visible);
    await tx.execute("UPDATE ps_crud SET data = ? WHERE id = ?", [JSON.stringify(entry), edit.id]);
  }
  const refused = await tx.getAll<{ id: string; data: string }>("SELECT id, data FROM rejected_uploads WHERE table_name = 'pages' AND row_id = ?", [pageId]);
  for (const edit of refused) {
    const data = JSON.parse(edit.data) as { properties?: unknown };
    if (data.properties === undefined) continue;
    data.properties = splitProperties(parsePageProperties(data.properties)).visible;
    await tx.execute("UPDATE rejected_uploads SET data = ? WHERE id = ?", [JSON.stringify(data), edit.id]);
  }
}

/** Puts an open note's text back where every other note's is. */
export async function removeLock(note: LockedNote, database: Database = db): Promise<void> {
  if (note.partProblem) throw new LockProblem("Part of this note can't be opened, so its lock has to stay.");
  const { pageId } = note;
  const resume = await stopSavingBlocks(pageId);
  const stored: StoredBytes[] = [];
  try {
    const { content, keys, rowIds } = await note.takeAll();
    const rows = await database.getAll<{ id: string; file_path: string }>("SELECT id, file_path FROM attachments WHERE page_id = ?", [pageId]);
    const ids = new Map<string, string>();
    const unused = unusedFiles(content);
    for (const file of content.files) {
      if (unused.includes(file)) continue;
      // Without a row too: the app can have closed between keeping a file and recording it.
      const bytes = await fileBytes(rows.find((row) => row.id === file.id) ?? { id: file.id, file_path: null });
      if (!bytes) throw new LockProblem(FILE_ELSEWHERE);
      const block = file.inline ? content.blocks.find((candidate) => candidate.content.includes(file.id)) : undefined;
      const plain = await storeFileBytes(await openSealedFile(file, keys, bytes), block ? { blockId: block.id } : { pageId }, { fileName: file.name, mimeType: file.mimeType });
      stored.push(plain);
      ids.set(file.id, plain.id);
    }
    const { blocks, properties } = renameFiles(content, ids);
    const userId = await getCurrentUserId();
    await database.writeTransaction(async (tx) => {
      const [page] = await tx.getAll<{ properties: string | null }>("SELECT properties FROM pages WHERE id = ?", [pageId]);
      if (!page) throw new LockProblem("This note isn't on this device any more.");
      const sealed = await tx.getAll<{ id: string }>("SELECT id FROM encrypted_items WHERE item_type = ? AND item_id = ?", [NOTE_ITEM, pageId]);
      // Everything encrypted is deleted below, so nothing may be there that isn't in `content`.
      if (sealed.some((row) => !rowIds.includes(row.id)) || note.isDirty || JSON.stringify(note.getContent()) !== JSON.stringify(content)) throw new LockProblem(CHANGED);
      const visible: Record<string, JsonValue | undefined> = { ...splitProperties(parsePageProperties(page.properties)).visible, encrypted: undefined };
      await tx.execute("UPDATE pages SET properties = ?, updated_at = " + SQL_UTC_NOW_EXPRESSION + " WHERE id = ?", [JSON.stringify({ ...properties, ...visible }), pageId]);
      for (const block of parentsFirst(blocks)) {
        await tx.execute(
          `INSERT INTO blocks (id, user_id, page_id, parent_block_id, type, content, sort_rank, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ${SQL_UTC_NOW_EXPRESSION})`,
          [block.id, userId, pageId, block.parent_block_id, block.type, block.content, block.sort_rank],
        );
        await reconcileNoteBlockEdges(block.id, normalizeNoteDocument(block.content) as JsonValue, tx);
      }
      const gone = content.files.map((file) => file.id);
      await tx.execute(`DELETE FROM attachments WHERE id IN (${list(gone)})`, gone);
      for (const file of stored) await insertAttachmentRow(file, tx);
      await deleteItems(NOTE_ITEM, pageId, tx);
    });
    void purgeFiles(content.files.map((file) => ({ id: file.id, file_path: rows.find((row) => row.id === file.id)?.file_path ?? null })));
  } catch (error) {
    resume();
    await Promise.all(stored.map((file) => discardStoredBytes(file)));
    throw error;
  }
}
