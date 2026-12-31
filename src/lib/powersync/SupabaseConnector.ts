import { PowerSyncBackendConnector, AbstractPowerSyncDatabase, UpdateType } from '@powersync/web';
import { createClient } from '../supabase/client';
import { eachAtOnce } from '../shared/each-at-once';
import { logger as log } from '../shared/logger';
import { keepRejected } from './rejected-uploads';
import {
  chunk,
  collapseCrudOps,
  isFatalResponseCode,
  isForeignKeyViolation,
  orderTables,
  UploadError,
  DELETE_TABLE_ORDER,
  PUT_TABLE_ORDER,
  type CollapsibleOp,
  type CrudOpKind,
} from './upload-helpers';

const OP_KIND: Record<UpdateType, CrudOpKind> = {
  [UpdateType.PUT]: 'put',
  [UpdateType.PATCH]: 'patch',
  [UpdateType.DELETE]: 'delete',
};

/**
 * CRUD entries pulled per `uploadData` call.
 *
 * `uploadData` is called again while anything is left, so this is only about how
 * many round trips a bulk write costs: an import writing thousands of rows drains
 * in a handful of calls rather than dozens. The ops are still applied in order,
 * and each request's payload is bounded by the chunk sizes below.
 */
const CRUD_BATCH_LIMIT = 1000;

/** Rows per upsert request — a batch of a thousand blocks is several MB of JSON. */
const UPSERT_CHUNK = 200;
/** Each row is a whole note, up to a megabyte. */
const ENCRYPTED_CHUNK = 10;

/** Ids per delete request: PostgREST puts `id=in.(…)` in the URL, which has limits. */
const DELETE_CHUNK = 100;
/** Changed rows sent at the same time. */
const PATCHES_AT_ONCE = 6;

/**
 * Foreign keys between synced tables: a column, and the table it points into. A row
 * whose parent is gone from this device is dropped. `encrypted_items` is left out:
 * it is in `MUST_ARRIVE`, so it never comes this far.
 */
const PARENTS: Record<string, [column: string, table: string][]> = {
  tasks: [['parent_id', 'tasks']],
  folders: [['parent_id', 'folders']],
  pages: [['folder_id', 'folders']],
  blocks: [['page_id', 'pages'], ['parent_block_id', 'blocks']],
  entity_tags: [['tag_id', 'tags']],
  attachments: [['page_id', 'pages'], ['block_id', 'blocks']],
};

/**
 * Links the server clears when what they point at is deleted (ON DELETE SET NULL).
 * A note filed in a folder that another device deleted is still a note: it goes up
 * without the link, as the server would have left it.
 */
const LOOSE_LINKS: Record<string, string> = { folders: 'parent_id', pages: 'folder_id' };

/**
 * Tables whose rows are never set aside when the server refuses them. The deletes
 * after such a row remove the plain text it replaces, so carrying on would leave the
 * server with neither. Uploading stops until the cause is put right.
 */
const MUST_ARRIVE = new Set(['encryption_keys', 'encrypted_items']);

/** Columns that are JSONB in Supabase but stored as TEXT in PowerSync. */
export const JSON_COLUMNS: Record<string, Set<string>> = {
  pages: new Set(['properties']),
  blocks: new Set(['content']),
  property_definitions: new Set(['config']),
};

/** Parse known JSON columns from text back to objects for Supabase upload. */
export function parseJsonColumns(table: string, opData: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!opData) return {};
  const jsonCols = JSON_COLUMNS[table];
  if (!jsonCols) return { ...opData };

  const result = { ...opData };
  for (const col of jsonCols) {
    const val = result[col];
    if (typeof val === 'string') {
      try { result[col] = JSON.parse(val); } catch { /* keep as string */ }
    }
  }
  return result;
}

export class SupabaseConnector implements PowerSyncBackendConnector {
  client = createClient();

  async fetchCredentials() {
    log.info("Fetching credentials...");
    const { data: { session }, error } = await this.client.auth.getSession();

    if (error) {
      log.error("fetchCredentials error:", error.message);
      return null;
    }

    if (!session) {
      log.warn("fetchCredentials: No session available");
      return null;
    }

    const endpoint = process.env.NEXT_PUBLIC_POWERSYNC_URL;
    if (!endpoint) {
      throw new Error("NEXT_PUBLIC_POWERSYNC_URL is not set");
    }

    log.info("Credentials obtained, token expires at:", new Date(session.expires_at! * 1000).toLocaleTimeString());
    return {
      endpoint,
      token: session.access_token,
      expiresAt: new Date(session.expires_at ? session.expires_at * 1000 : Date.now() + 60 * 60 * 1000)
    };
  }

  /**
   * Pre-sorted Batch Strategy:
   * Groups all operations by type and table, then executes bulk calls.
   * PUT → batch upsert per table
   * DELETE → batch delete per table
   * PATCH → one update per row, a few at a time
   */
  async uploadData(database: AbstractPowerSyncDatabase): Promise<void> {
    // Signed out, every write is refused as if it were wrong for good. Wait instead.
    const { data: { session } } = await this.client.auth.getSession();
    if (!session) throw new Error("Signed out; keeping changes queued");

    // getCrudBatch returns pending CRUD ops (limited to prevent oversized requests)
    const batch = await database.getCrudBatch(CRUD_BATCH_LIMIT);
    if (!batch) return;

    // Collapse the batch to one net op per (table, id), honouring op ORDER so a
    // deterministic-id row that is deleted then re-created (e.g. an empty
    // daily-journal system page pruned then reopened) is never
    // both upserted and deleted in one batch (see collapseCrudOps).
    const ops = batch.crud.map((op) => ({
      kind: OP_KIND[op.op],
      table: op.table,
      id: op.id,
      data: { ...parseJsonColumns(op.table, op.opData), id: op.id } as Record<string, unknown>,
    }));
    const { putOps, deleteOps, patchOps } = collapseCrudOps(ops);

    // Written down only once the batch is through: a retry would list them twice.
    const refused: { op: CollapsibleOp; reason: string }[] = [];

    try {
      // Execute bulk PUTs (upsert) per table, in chunks so one request stays small
      for (const table of orderTables(Object.keys(putOps), PUT_TABLE_ORDER)) {
        const records = [...putOps[table].values()];
        log.info(`BATCH PUT ${table}: ${records.length} record(s)`);
        for (const part of chunk(records, table === 'encrypted_items' ? ENCRYPTED_CHUNK : UPSERT_CHUNK)) {
          const { error } = await this.client.from(table).upsert(part);
          if (!error) continue;
          if (MUST_ARRIVE.has(table) || !isFatalResponseCode(error.code)) throw new UploadError(`PUT ${table} failed: ${error.message}`, error.code);
          // An upsert fails whole, so one bad row takes the good ones with it.
          refused.push(...(await this.upsertOneByOne(database, table, part)));
        }
      }

      // Execute bulk DELETEs per table
      for (const table of orderTables(Object.keys(deleteOps), DELETE_TABLE_ORDER)) {
        const ids = [...deleteOps[table]];
        if (ids.length === 0) continue;
        log.info(`BATCH DELETE ${table}: ${ids.length} record(s)`);
        for (const part of chunk(ids, DELETE_CHUNK)) {
          const { error } = await this.client.from(table).delete().in('id', part);
          if (!error) continue;
          if (!isFatalResponseCode(error.code)) throw new UploadError(`DELETE ${table} failed: ${error.message}`, error.code);
          refused.push(...part.map((id) => ({ op: { kind: 'delete' as const, table, id, data: {} }, reason: error.message })));
        }
      }

      // Each row changes different columns, so each is its own request.
      await eachAtOnce(patchOps, PATCHES_AT_ONCE, async (op) => {
        log.info(`PATCH ${op.table}/${op.id}`, Object.keys(op.data).join(", "));
        let { error } = await this.client.from(op.table).update(op.data).eq('id', op.id);
        const loose = LOOSE_LINKS[op.table];
        if (isForeignKeyViolation(error) && loose && op.data[loose]) {
          ({ error } = await this.client.from(op.table).update({ ...op.data, [loose]: null }).eq('id', op.id));
        }
        if (!error) return;
        if (!isFatalResponseCode(error.code)) throw new UploadError(`PATCH ${op.table}/${op.id} failed: ${error.message}`, error.code);
        refused.push({ op, reason: error.message });
      });
    } catch (ex: unknown) {
      // Nothing permanent gets here, so the whole batch is tried again after a delay.
      log.error("Upload error (will retry):", ex instanceof Error ? ex.message : String(ex));
      throw ex;
    }

    for (const { op, reason } of refused) {
      log.error(`Refused for good, set aside: ${op.kind} ${op.table}/${op.id}: ${reason}`);
      await keepRejected(database, op, reason);
    }
    await batch.complete();

    const total = Object.values(putOps).reduce((s, r) => s + r.size, 0)
      + Object.values(deleteOps).reduce((s, r) => s + r.size, 0)
      + patchOps.length;
    log.info(`Upload complete — ${total - refused.length} of ${total} op(s)`);
  }

  /**
   * Upserts records one at a time, after the bulk request was refused, and returns
   * the ones the server will never take.
   *
   * A row can point at another in the same batch (a subtask at its task), so rows
   * refused for a missing parent are tried again as long as others get through.
   * One whose parent is gone from this device too is an orphan of a delete, and is
   * dropped: there is nothing left for it to belong to. A row in `LOOSE_LINKS`
   * outlives its parent, so it is sent without the link first.
   */
  private async upsertOneByOne(database: AbstractPowerSyncDatabase, table: string, records: Record<string, unknown>[]) {
    const refused: { op: CollapsibleOp; reason: string }[] = [];
    let waiting = records;
    while (waiting.length > 0) {
      const orphans: { record: Record<string, unknown>; reason: string }[] = [];
      for (const record of waiting) {
        const { error } = await this.client.from(table).upsert(record);
        if (!error) continue;
        if (isForeignKeyViolation(error)) orphans.push({ record, reason: error.message });
        else if (isFatalResponseCode(error.code)) refused.push({ op: { kind: 'put', table, id: String(record.id), data: record }, reason: error.message });
        else throw new UploadError(`PUT ${table} failed: ${error.message}`, error.code);
      }
      const progressed = orphans.length < waiting.length;
      const own = (PARENTS[table] ?? []).filter(([, parent]) => parent === table).map(([column]) => column);
      const again = ({ record }: { record: Record<string, unknown> }) => progressed && own.some((column) => record[column]);
      waiting = orphans.filter(again).map(({ record }) => record);
      const loose = LOOSE_LINKS[table];
      const stuck = orphans.filter((orphan) => !again(orphan));
      const stuckIds = new Set(stuck.map(({ record }) => record.id));
      const left: typeof stuck = [];
      for (const orphan of stuck) {
        const { record } = orphan;
        // Not one whose folder is itself stuck here: that folder may yet go up.
        if (loose && record[loose] && !stuckIds.has(record[loose])) {
          const { error } = await this.client.from(table).upsert({ ...record, [loose]: null });
          if (!error) continue;
          if (!isFatalResponseCode(error.code)) throw new UploadError(`PUT ${table} failed: ${error.message}`, error.code);
        }
        left.push(orphan);
      }
      if (left.length < stuck.length && own.includes(loose)) {
        waiting = [...waiting, ...left.map(({ record }) => record)];
        continue;
      }
      for (const { record, reason } of left) {
        if (await this.parentIsHere(database, table, record)) refused.push({ op: { kind: 'put', table, id: String(record.id), data: record }, reason });
        else log.warn(`Dropping orphaned ${table} row ${String(record.id)}: its parent was deleted`);
      }
    }
    return refused;
  }

  private async parentIsHere(database: AbstractPowerSyncDatabase, table: string, record: Record<string, unknown>): Promise<boolean> {
    for (const [column, parent] of PARENTS[table] ?? []) {
      const id = record[column];
      if (id && !(await database.getOptional(`SELECT id FROM ${parent} WHERE id = ?`, [id]))) return false;
    }
    return true;
  }
}
