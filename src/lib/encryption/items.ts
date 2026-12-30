import { v4 as uuidv4 } from "uuid";

import { FORMAT_VERSION, fromBase64, itemBinding, openBytes, sealBytes, toBase64 } from "@/lib/encryption/crypto";
import type { DbContext } from "@/lib/links/links";
import { db } from "@/lib/powersync/db";
import { getCurrentUserId } from "@/lib/shared/auth";
import { SQL_UTC_NOW_EXPRESSION } from "@/lib/shared/debounced-update";

/** Why a row has no value: its key isn't open here, it won't decrypt, or a newer Dash wrote it. */
export type ItemProblem = "no-key" | "damaged" | "newer";

export interface ReadItem<T> {
  id: string;
  keyId: string;
  createdAt: string;
  value: T | null;
  problem: ItemProblem | null;
}

/** An encrypted row, ready to write. */
export interface SealedItem {
  id: string;
  userId: string;
  itemType: string;
  itemId: string;
  keyId: string;
  version: number;
  data: string;
}

interface ItemRow {
  id: string;
  key_id: string | null;
  version: number | null;
  data: string | null;
  created_at: string | null;
}

/** An item's rows, oldest first: more than one when two devices saved at once. A bad row is reported, never thrown. */
export async function readItems<T>(keys: ReadonlyMap<string, CryptoKey>, itemType: string, itemId: string, ctx: DbContext = db): Promise<ReadItem<T>[]> {
  // As a time, not text: a synced row can have a space where a local one has a "T".
  const rows = await ctx.getAll<ItemRow>(
    "SELECT id, key_id, version, data, created_at FROM encrypted_items WHERE item_type = ? AND item_id = ? ORDER BY julianday(created_at), id",
    [itemType, itemId],
  );
  return Promise.all(
    rows.map(async (row) => {
      const read = { id: row.id, keyId: row.key_id ?? "", createdAt: row.created_at ?? "" };
      const failed = (problem: ItemProblem) => ({ ...read, value: null, problem });
      if ((row.version ?? 0) > FORMAT_VERSION) return failed("newer");
      const key = keys.get(read.keyId);
      if (!key) return failed("no-key");
      try {
        const plain = await openBytes(key, fromBase64(row.data ?? ""), itemBinding(itemType, itemId));
        return { ...read, value: JSON.parse(new TextDecoder().decode(plain)) as T, problem: null };
      } catch {
        return failed("damaged");
      }
    }),
  );
}

/** Encrypt a value for an item. Call it before opening a transaction: no waiting on encryption inside one. */
export async function sealItem(itemType: string, itemId: string, keyId: string, key: CryptoKey, value: unknown): Promise<SealedItem> {
  const sealed = await sealBytes(key, new TextEncoder().encode(JSON.stringify(value)), itemBinding(itemType, itemId));
  return { id: uuidv4(), userId: await getCurrentUserId(), itemType, itemId, keyId, version: FORMAT_VERSION, data: toBase64(sealed) };
}

/**
 * Add the row and delete the ones it was based on, in the caller's transaction. Never
 * an update: a row another device added meanwhile isn't in `replaces`, so it stays.
 */
export async function insertSealedItem(sealed: SealedItem, replaces: readonly string[], ctx: DbContext): Promise<void> {
  await ctx.execute(
    `INSERT INTO encrypted_items (id, user_id, item_type, item_id, key_id, version, data, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ${SQL_UTC_NOW_EXPRESSION})`,
    [sealed.id, sealed.userId, sealed.itemType, sealed.itemId, sealed.keyId, sealed.version, sealed.data],
  );
  for (const id of replaces) {
    await ctx.execute("DELETE FROM encrypted_items WHERE id = ? AND item_type = ? AND item_id = ?", [id, sealed.itemType, sealed.itemId]);
  }
}

export async function deleteItems(itemType: string, itemId: string, ctx: DbContext): Promise<void> {
  await ctx.execute("DELETE FROM encrypted_items WHERE item_type = ? AND item_id = ?", [itemType, itemId]);
}
