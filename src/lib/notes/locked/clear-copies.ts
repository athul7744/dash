import { clearRememberedQueries } from "@/hooks/use-cached-query";
import { NOTE_ITEM } from "@/lib/notes/locked/content";
import { db } from "@/lib/powersync/db";
import { eraseDeleted, overwriteDeleted } from "@/lib/powersync/erase";
import { forgetNoteText } from "@/lib/search/search-index";
import { logger as log } from "@/lib/shared/logger";
import * as blobStore from "@/lib/storage/local-blob-store";

/**
 * Takes the old words of locked notes out of this device's database file. Locking
 * does it on the device that locks. Another one only gets the deletes, which leave
 * the words in the file. So does the locking one, for the copies it downloaded: they
 * go when the server has the deletes, which can be after a restart. The files a note
 * had before it was locked go too.
 */

const CLEARED = "locked_cleared";
const SETTLE_MS = 5_000;
const RETRY_MS = 60_000;
/** Bytes are stored before their row is written, so new ones without a row are not old ones. */
const FILE_AGE_MS = 60 * 60_000;

let watching = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | null = null;

const readCleared = async (): Promise<string[]> => {
  const row = await db.getOptional<{ value: string }>("SELECT value FROM device_state WHERE id = ?", [CLEARED]);
  return row ? (JSON.parse(row.value) as string[]) : [];
};

const saveCleared = (ids: string[]) =>
  db.writeTransaction(async (tx) => {
    await tx.execute("DELETE FROM device_state WHERE id = ?", [CLEARED]);
    await tx.execute("INSERT INTO device_state (id, value) VALUES (?, ?)", [CLEARED, JSON.stringify(ids)]);
  });

/** Whether the note's rows, or PowerSync's downloaded copies of them, are still readable here. */
async function hasPlainRows(pageId: string): Promise<boolean> {
  if (await db.getOptional("SELECT 1 FROM blocks WHERE page_id = ? LIMIT 1", [pageId])) return true;
  const copy = await db.getOptional(
    `SELECT 1 FROM ps_oplog WHERE data IS NOT NULL AND (
       (row_type = 'blocks' AND json_extract(data, '$.page_id') = ?)
       OR (row_type = 'pages' AND row_id = ? AND NOT coalesce(json_extract(json_extract(data, '$.properties'), '$.encrypted'), 0)))
     LIMIT 1`,
    [pageId, pageId],
  );
  return copy !== null && copy !== undefined;
}

/** Another device deleted these files' rows. Their bytes stay here until something removes them. */
async function removeOldFiles() {
  const stored = await blobStore.storedBefore(Date.now() - FILE_AGE_MS);
  if (stored.length === 0) return;
  // A refused upload can still be tried again, and needs its file.
  const rows = await db.getAll<{ id: string }>("SELECT id FROM attachments UNION SELECT row_id FROM rejected_uploads WHERE table_name = 'attachments'");
  const used = new Set(rows.map((row) => row.id));
  for (const id of stored) if (!used.has(id)) await blobStore.remove(id);
}

/** Clear what can be cleared now. True when nothing is left to do. */
export async function clearLockedCopies(): Promise<boolean> {
  const locked = (await db.getAll<{ id: string }>("SELECT DISTINCT item_id AS id FROM encrypted_items WHERE item_type = ?", [NOTE_ITEM])).map((row) => row.id);
  const before = await readCleared();
  // One whose lock came off starts over if it is locked again.
  const cleared = before.filter((id) => locked.includes(id));
  if (locked.length > 0) {
    await overwriteDeleted();
    await removeOldFiles();
  }

  const todo = locked.filter((id) => !cleared.includes(id));
  const ready: string[] = [];
  for (const id of todo) if (!(await hasPlainRows(id))) ready.push(id);
  if (ready.length > 0) {
    // A lock that came from another device: the lists read before it still hold the words.
    clearRememberedQueries();
    for (const id of ready) await forgetNoteText(id);
    if (await eraseDeleted()) cleared.push(...ready);
  }
  if (cleared.length !== before.length || ready.length > 0) await saveCleared(cleared);
  return cleared.length === locked.length;
}

function schedule(delay: number) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (running) return schedule(SETTLE_MS);
    running = clearLockedCopies()
      .catch((error) => {
        log.warn("Couldn't clear the old copies of locked notes", error);
        return false;
      })
      .then((isDone) => {
        running = null;
        schedule(isDone ? FILE_AGE_MS : RETRY_MS);
      });
  }, delay);
}

/** Look now, and again whenever a note is locked, here or on another device. */
export function watchLockedCopies(): void {
  if (watching) return;
  watching = true;
  schedule(SETTLE_MS);
  db.onChangeWithCallback({ onChange: () => schedule(SETTLE_MS) }, { tables: ["encrypted_items"] });
}
