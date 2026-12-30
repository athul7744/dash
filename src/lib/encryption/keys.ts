import { v4 as uuidv4 } from "uuid";

import { DecryptError, exportKey, FORMAT_VERSION, fromBase64, importKey, newKey, openBytes, sealBytes, toBase64 } from "@/lib/encryption/crypto";
import type { DbContext } from "@/lib/links/links";
import { db } from "@/lib/powersync/db";
import { requireServerTable } from "@/lib/powersync/server-tables";
import { getCurrentUserId } from "@/lib/shared/auth";
import { SQL_UTC_NOW_EXPRESSION } from "@/lib/shared/debounced-update";

type Database = DbContext & { writeTransaction<T>(run: (tx: DbContext) => Promise<T>): Promise<T> };

/** The password opens none of the keys. */
export class WrongPasswordError extends Error {}

/** A new password with nothing in it. */
export class EmptyPasswordError extends Error {}

/** What one guess at the password costs. Each row keeps its own, so these can rise later. */
export interface KdfCosts {
  memory: number; // KiB
  iterations: number;
  parallelism: number;
}

/** 64 MiB fits an older phone's web view; three passes make up for not asking for more. */
export const KDF_COSTS: KdfCosts = { memory: 64 * 1024, iterations: 3, parallelism: 1 };

// Rows come from the server: a bad one mustn't be able to use up the phone's memory or time.
const MAX_MEMORY = 1024 * 1024;
const MAX_ITERATIONS = 100;
const SALT_BYTES = 16;

type Kdf = KdfCosts & { salt: Uint8Array };

interface KeyRow {
  id: string;
  wrapped_key: string | null;
  kdf: string | null;
  version: number | null;
}

const keyBinding = (purpose: string, id: string) => JSON.stringify(["key", FORMAT_VERSION, purpose, id]);

/** The same letters can be typed as different characters on two keyboards; NFKC makes them one. */
const normalise = (password: string) => password.normalize("NFKC");

function requirePassword(password: string) {
  if (!normalise(password)) throw new EmptyPasswordError("Type a password");
}

async function passwordKey(password: string, { salt, memory, iterations, parallelism }: Kdf): Promise<CryptoKey> {
  // Loaded only when a password is used, to keep it out of the first bundle.
  const { argon2id } = await import("hash-wasm");
  const raw = await argon2id({ password: normalise(password), salt, memorySize: memory, iterations, parallelism, hashLength: 32, outputType: "binary" });
  return importKey(raw);
}

/** The settings in a row, or null when this version can't use them. */
function parseKdf(text: string | null): Kdf | null {
  try {
    const { algorithm, salt, memory, iterations, parallelism } = JSON.parse(text ?? "");
    const whole = [memory, iterations, parallelism].every((cost) => Number.isInteger(cost) && cost > 0);
    if (algorithm !== "argon2id" || !whole || parallelism > 16 || memory < 8 * parallelism || memory > MAX_MEMORY || iterations > MAX_ITERATIONS) return null;
    const bytes = fromBase64(salt);
    return bytes.length < 8 ? null : { salt: bytes, memory, iterations, parallelism };
  } catch {
    return null;
  }
}

/** The two columns that hold a key under a password, with a new salt each time. */
async function wrap(purpose: string, id: string, rawKey: Uint8Array, password: string, costs: KdfCosts) {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const sealed = await sealBytes(await passwordKey(password, { ...costs, salt }), rawKey, keyBinding(purpose, id));
  const { memory, iterations, parallelism } = costs;
  return { wrappedKey: toBase64(sealed), kdf: JSON.stringify({ algorithm: "argon2id", salt: toBase64(salt), memory, iterations, parallelism }) };
}

/** The raw key in a row, or null when this password doesn't open it. */
async function unwrap(purpose: string, row: KeyRow, password: string): Promise<Uint8Array | null> {
  const kdf = parseKdf(row.kdf);
  if (!kdf || (row.version ?? 0) > FORMAT_VERSION) return null;
  let sealed: Uint8Array;
  try {
    sealed = fromBase64(row.wrapped_key ?? "");
  } catch {
    return null;
  }
  // Outside the try: running out of memory here isn't a wrong password.
  const key = await passwordKey(password, kdf);
  try {
    return await openBytes(key, sealed, keyBinding(purpose, row.id));
  } catch (error) {
    if (error instanceof DecryptError) return null;
    throw error;
  }
}

/** Every raw key the password opens. One row at a time, since each takes the full memory. */
async function openRows(purpose: string, password: string, database: DbContext): Promise<Map<string, Uint8Array>> {
  const opened = new Map<string, Uint8Array>();
  if (normalise(password)) {
    const rows = await database.getAll<KeyRow>("SELECT id, wrapped_key, kdf, version FROM encryption_keys WHERE purpose = ? ORDER BY created_at, id", [purpose]);
    for (const row of rows) {
      const raw = await unwrap(purpose, row, password);
      if (raw) opened.set(row.id, raw);
    }
  }
  if (opened.size === 0) throw new WrongPasswordError("Wrong password");
  return opened;
}

/** Make a key and store it under the password. `costs` is there for tests. */
export async function createKey(purpose: string, password: string, database: Database = db, costs: KdfCosts = KDF_COSTS): Promise<{ id: string; key: CryptoKey }> {
  requirePassword(password);
  await requireServerTable("encryption_keys");
  await requireServerTable("encrypted_items");
  const id = uuidv4();
  const key = await newKey();
  const { wrappedKey, kdf } = await wrap(purpose, id, await exportKey(key), password, costs);
  await database.execute(
    `INSERT INTO encryption_keys (id, user_id, purpose, wrapped_key, kdf, version, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ${SQL_UTC_NOW_EXPRESSION}, ${SQL_UTC_NOW_EXPRESSION})`,
    [id, await getCurrentUserId(), purpose, wrappedKey, kdf, FORMAT_VERSION],
  );
  return { id, key };
}

export async function hasKeys(purpose: string, database: DbContext = db): Promise<boolean> {
  return (await database.getAll("SELECT id FROM encryption_keys WHERE purpose = ? LIMIT 1", [purpose])).length > 0;
}

/**
 * Every key of the purpose that the password opens, by id. Two devices set up apart
 * can each have made one, with different passwords, so some rows may stay shut.
 */
export async function unlockKeys(purpose: string, password: string, database: DbContext = db): Promise<Map<string, CryptoKey>> {
  const keys = new Map<string, CryptoKey>();
  for (const [id, raw] of await openRows(purpose, password, database)) keys.set(id, await importKey(raw));
  return keys;
}

/** Put every key the old password opens under the new one. The keys stay the same, so no item changes. */
export async function changePassword(purpose: string, oldPassword: string, newPassword: string, database: Database = db, costs: KdfCosts = KDF_COSTS): Promise<void> {
  requirePassword(newPassword);
  const wrapped: { id: string; wrappedKey: string; kdf: string }[] = [];
  for (const [id, raw] of await openRows(purpose, oldPassword, database)) wrapped.push({ id, ...(await wrap(purpose, id, raw, newPassword, costs)) });
  // All or none, so no key is left under the old password.
  await database.writeTransaction(async (tx) => {
    for (const { id, wrappedKey, kdf } of wrapped) {
      await tx.execute(
        `UPDATE encryption_keys SET wrapped_key = ?, kdf = ?, version = ?, updated_at = ${SQL_UTC_NOW_EXPRESSION} WHERE id = ?`,
        [wrappedKey, kdf, FORMAT_VERSION, id],
      );
    }
  });
}
