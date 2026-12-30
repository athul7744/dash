import type { AbstractPowerSyncDatabase } from "@powersync/web";

import { db } from "@/lib/powersync/db";
import { logger as log } from "@/lib/shared/logger";

type Database = Pick<AbstractPowerSyncDatabase, "execute" | "writeLock">;

/** These answer with a row. */
const pragma = (database: Database, sql: string) => database.writeLock((tx) => tx.getAll<Record<string, number>>(`PRAGMA ${sql}`));

/** From here on, a deleted row is overwritten in the file rather than left until its space is used again. */
export async function overwriteDeleted(database: Database = db): Promise<void> {
  await pragma(database, "secure_delete = ON");
}

/**
 * Rewrites the database file without what was deleted from it before, and empties
 * the log beside it. False when that failed: old copies may still be in the file.
 */
export async function eraseDeleted(database: Database = db): Promise<boolean> {
  try {
    await database.execute("VACUUM");
    const [log] = await pragma(database, "wal_checkpoint(TRUNCATE)");
    // Busy: a read held the log open, so it wasn't emptied.
    return !log?.busy;
  } catch (error) {
    log.warn("Couldn't clear deleted text from the database file", error);
    return false;
  }
}
