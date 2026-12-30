import { deleteNotePage } from "@/lib/notes/notes";
import { sessionKeys } from "@/lib/encryption/session";
import { db } from "@/lib/powersync/db";
import { purgeFiles } from "@/lib/storage/attachments";

import { NOTE_ITEM, NOTE_KEYS } from "./content";

/**
 * The locked notes that no open key can read. With no key open that is all of them,
 * those in the trash too. Two devices can each have set a password, so notes that
 * one password has opened are not lost with the other.
 */
export async function forgottenNotes(): Promise<{ id: string; title: string | null }[]> {
  const open = [...(sessionKeys(NOTE_KEYS)?.keys() ?? [])];
  const hasRow = (test: string) => `EXISTS (SELECT 1 FROM encrypted_items WHERE item_type = ? AND item_id = pages.id ${test})`;
  const ofNote = open.length > 0 ? `AND ${hasRow("")} AND NOT ${hasRow("AND key_id IN (SELECT value FROM json_each(?))")}` : "";
  return db.getAll(
    `SELECT id, title FROM pages WHERE json_extract(properties, '$.encrypted') ${ofNote} ORDER BY title COLLATE NOCASE`,
    open.length > 0 ? [NOTE_ITEM, NOTE_ITEM, JSON.stringify(open)] : [],
  );
}

/**
 * For a forgotten password: deletes these notes for good, then the keys it opened, so
 * the next lock asks for a new one. Stopped half-way, it can run again.
 */
export async function resetPassword(notes: readonly { id: string }[]): Promise<void> {
  for (const { id } of notes) {
    const files = await db.getAll<{ id: string; file_path: string | null }>("SELECT id, file_path FROM attachments WHERE page_id = ?", [id]);
    await deleteNotePage(id);
    void purgeFiles(files);
  }
  const open = JSON.stringify([...(sessionKeys(NOTE_KEYS)?.keys() ?? [])]);
  await db.writeTransaction(async (tx) => {
    // Text of notes that are gone already. The server keeps a key while any text needs it.
    await tx.execute("DELETE FROM encrypted_items WHERE item_type = ? AND key_id NOT IN (SELECT value FROM json_each(?))", [NOTE_ITEM, open]);
    await tx.execute("DELETE FROM encryption_keys WHERE purpose = ? AND id NOT IN (SELECT value FROM json_each(?))", [NOTE_KEYS, open]);
  });
}
