import type { AbstractPowerSyncDatabase } from "@powersync/web";
import { v4 as uuidv4 } from "uuid";

import type { CrudOpKind } from "./upload-helpers";

export interface RejectedUpload {
  id: string;
  table_name: string;
  row_id: string;
  kind: CrudOpKind;
  data: string;
  reason: string;
  created_at: string;
}

export const REJECTED_UPLOADS_QUERY = "SELECT * FROM rejected_uploads ORDER BY created_at DESC";

type Writer = Pick<AbstractPowerSyncDatabase, "execute">;

/** Keeps a change the server refused, before the queue lets go of it. */
export async function keepRejected(db: Writer, op: { kind: CrudOpKind; table: string; id: string; data: Record<string, unknown> }, reason: string): Promise<void> {
  await db.execute(
    "INSERT INTO rejected_uploads (id, table_name, row_id, kind, data, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [uuidv4(), op.table, op.id, op.kind, JSON.stringify(op.data), reason, new Date().toISOString()],
  );
}

/** Makes the change again on this device, which queues it for upload. */
export async function retryRejected(db: AbstractPowerSyncDatabase, item: RejectedUpload): Promise<void> {
  const stored = JSON.parse(item.data) as Record<string, unknown>;
  const columns = Object.keys(stored).filter((column) => column !== "id");
  // JSON columns were parsed for the server; they are text here.
  const values = columns.map((column) => {
    const value = stored[column];
    return value !== null && typeof value === "object" ? JSON.stringify(value) : value;
  });
  await db.writeTransaction(async (tx) => {
    const table = `"${item.table_name}"`;
    const exists = (await tx.getAll(`SELECT id FROM ${table} WHERE id = ?`, [item.row_id])).length > 0;
    if (item.kind === "delete") {
      await tx.execute(`DELETE FROM ${table} WHERE id = ?`, [item.row_id]);
    } else if (exists && item.kind === "patch") {
      await tx.execute(`UPDATE ${table} SET ${columns.map((c) => `"${c}" = ?`).join(", ")} WHERE id = ?`, [...values, item.row_id]);
    } else if (item.kind === "put") {
      // Remade, not updated: an update uploads only what differs, and the server has no row to change.
      if (exists) await tx.execute(`DELETE FROM ${table} WHERE id = ?`, [item.row_id]);
      await tx.execute(
        `INSERT INTO ${table} (id, ${columns.map((c) => `"${c}"`).join(", ")}) VALUES (?, ${columns.map(() => "?").join(", ")})`,
        [item.row_id, ...values],
      );
    }
    await tx.execute("DELETE FROM rejected_uploads WHERE id = ?", [item.id]);
  });
}

export async function dismissRejected(db: Writer, id: string): Promise<void> {
  await db.execute("DELETE FROM rejected_uploads WHERE id = ?", [id]);
}
