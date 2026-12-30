/**
 * Undoing an import after the fact.
 *
 * Whether an import was any good shows once you have opened a few of its notes, so
 * the undo has to outlive the dialog. It needs no storage of its own: every page an
 * import wrote carries `properties.importedBatch`.
 */

import type { DbContext } from "@/lib/links/links";
import { db } from "@/lib/powersync/db";
import { deleteEntityAttachments } from "@/lib/storage/attachments";
import { SQL_UTC_NOW_EXPRESSION as NOW } from "@/lib/shared/debounced-update";

/** The newest import still standing. One already in the Trash has nothing left to undo. */
export const LAST_IMPORT_BATCH_QUERY = `
  SELECT json_extract(properties, '$.importedBatch') AS batch_id,
         json_extract(properties, '$.importedAt') AS imported_at,
         count(*) AS page_count
  FROM pages
  WHERE deleted_at IS NULL AND json_extract(properties, '$.importedBatch') IS NOT NULL
  GROUP BY batch_id
  ORDER BY imported_at DESC
  LIMIT 1
`;

export interface ImportBatchSummary {
  batchId: string;
  importedAt: string;
  pageCount: number;
}

export interface LastImportBatchRow {
  batch_id: string | null;
  imported_at: string | null;
  page_count: number;
}

export function toImportBatchSummary(row: LastImportBatchRow | undefined): ImportBatchSummary | null {
  if (!row?.batch_id) return null;
  return {
    batchId: row.batch_id,
    importedAt: row.imported_at ?? "",
    pageCount: row.page_count,
  };
}

/**
 * Take one import back: its notes go to the Trash, where each can be restored, and
 * what it added to the journal comes out of it. All in one write: note by note, every
 * list on screen would be read again hundreds of times.
 */
export async function undoImportBatch(batchId: string): Promise<{ notes: number; days: number }> {
  return db.writeTransaction(async (tx) => {
    const rows = await tx.getAll<{ id: string; kind: string | null; properties: string | null }>(
      `SELECT id, json_extract(properties, '$.kind') AS kind, properties FROM pages
       WHERE deleted_at IS NULL AND json_extract(properties, '$.importedBatch') = ?`,
      [batchId],
    );
    const notes = rows.filter((row) => !row.kind);
    const days = rows.filter((row) => row.kind);

    const ids = JSON.stringify(notes.map((note) => note.id));
    await tx.execute(`UPDATE pages SET deleted_at = ${NOW}, updated_at = ${NOW} WHERE id IN (SELECT value FROM json_each(?))`, [ids]);
    // What was logged against a note goes with it, as in `softDeleteEntity`.
    await tx.execute(
      `UPDATE blocks SET deleted_at = ${NOW}, updated_at = ${NOW}
       WHERE type = 'occurrence' AND deleted_at IS NULL AND json_extract(content, '$.subjectId') IN (SELECT value FROM json_each(?))`,
      [ids],
    );
    for (const day of days) await takeOutOfDay(day.id, JSON.parse(day.properties ?? "{}") as Record<string, unknown>, tx);

    return { notes: notes.length, days: days.length };
  });
}

/** Removes an import's lines from a day. A line changed since is the user's now, and stays. */
async function takeOutOfDay(pageId: string, properties: Record<string, unknown>, tx: DbContext): Promise<void> {
  const { importedBlocks, importedBlocksAt, importedNew, importedAt: _at, importedFrom: _from, importedBatch: _batch, ...rest } = properties;
  const imported = new Set(Array.isArray(importedBlocks) ? (importedBlocks as string[]) : []);
  const writtenAt = Date.parse(String(importedBlocksAt));

  const blocks = await tx.getAll<{ id: string; updated_at: string | null }>("SELECT id, updated_at FROM blocks WHERE page_id = ?", [pageId]);
  const ours = blocks.filter((block) => imported.has(block.id) && !(Date.parse(block.updated_at ?? "") > writtenAt));
  for (const { id } of ours) {
    await deleteEntityAttachments(id, tx);
    await tx.execute("DELETE FROM edges WHERE source_block_id = ?", [id]);
    await tx.execute("DELETE FROM blocks WHERE id = ?", [id]);
  }
  if (importedNew === true && ours.length === blocks.length) {
    await tx.execute("DELETE FROM pages WHERE id = ?", [pageId]);
  } else {
    await tx.execute(`UPDATE pages SET properties = ?, updated_at = ${NOW} WHERE id = ?`, [JSON.stringify(rest), pageId]);
  }
}
