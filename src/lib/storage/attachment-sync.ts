/**
 * The attachment reconciler — the sole maintainer of file bytes.
 *
 * PowerSync syncs the `attachments` rows; it never carries the bytes. This module
 * watches the table and reconciles Storage against it:
 *   - `uploadPending` pushes locally-cached bytes for `pending` rows, then marks
 *     them `synced`.
 *   - `resolveUrl` serves a row: local cache first, else download-and-cache.
 *   - `sweepFiles` compares Storage with the rows. It removes files whose row is
 *     gone, the backstop for a delete made offline, and has this device upload again
 *     a file that Storage lost.
 *
 * One `db.onChange` watcher drives it (local writes and synced remote writes
 * both fire), plus an `online` listener. Writers are serialized so two runs never
 * interleave, mirroring the search index.
 */

import { db } from "@/lib/powersync/db";
import { getCurrentUserId } from "@/lib/shared/auth";
import { logger as log } from "@/lib/shared/logger";
import { createClient } from "@/lib/supabase/client";
import type { AttachmentRecord } from "@/lib/powersync/AppSchema";
import { bucket } from "./attachments";
import { fileOpener } from "./file-openers";
import { blobPreview } from "./blob-preview";
import * as blobStore from "./local-blob-store";
import { persistStorage } from "./local-blob-store";
import { orphanPaths } from "./paths";

const UPLOAD_DEBOUNCE_MS = 500;
const SWEEP_MIN_INTERVAL_MS = 60_000;

let started = false;
let firstSyncDone = false;
let lastSweepAt = 0;

// Serialize every writer so two runs never interleave.
let chain: Promise<unknown> = Promise.resolve();
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const next = chain.catch(() => {}).then(fn);
  chain = next.catch(() => {});
  return next as Promise<T>;
}

function online(): boolean {
  return typeof navigator === "undefined" || navigator.onLine;
}

// --- Upload pending bytes ---

type PendingRow = { id: string; file_path: string; mime_type: string | null };

/**
 * Files uploaded at once.
 *
 * Each upload is one request that spends its time on the wire, and they're
 * independent of each other, so a vault import with sixty images has no reason to
 * send them one at a time. Bounded, because a phone on a slow connection does
 * worse with sixty at once than with a few.
 */
const UPLOAD_CONCURRENCY = 4;

async function uploadPending(): Promise<void> {
  if (!online()) return;
  const rows = await db.getAll<PendingRow>(
    "SELECT id, file_path, mime_type FROM attachments WHERE sync_state = 'pending'",
  );
  if (rows.length === 0) return;

  const queue = [...rows];
  const workers = Array.from({ length: Math.min(UPLOAD_CONCURRENCY, queue.length) }, async () => {
    for (let row = queue.shift(); row; row = queue.shift()) await uploadOne(row);
  });
  await Promise.all(workers);
}

/** One file's bytes. A failure is left `pending` for the next pass. */
async function uploadOne(row: PendingRow): Promise<void> {
  const blob = await blobStore.get(row.id);
  if (!blob) return; // bytes live on another device — not ours to upload
  log.info(`Attachment upload → ${row.file_path} (${blob.size} bytes)`);
  const { error } = await bucket().upload(row.file_path, blob, {
    contentType: row.mime_type ?? undefined,
    upsert: true,
  });
  if (error) {
    log.warn(`Attachment upload failed (will retry): ${row.file_path}`, error);
    return;
  }
  await db.execute("UPDATE attachments SET sync_state = 'synced' WHERE id = ?", [row.id]);
  log.info(`Attachment uploaded ✓ ${row.file_path}`);
}

// --- Read path ---

/**
 * Resolve a viewable blob URL for an attachment: the session preview first, then
 * the local cache, else download from Storage and cache it (so it works offline
 * next time). Returns null if the bytes can't be fetched. The caller owns the URL
 * and must revoke it.
 */
export async function resolveUrl(att: Pick<AttachmentRecord, "id" | "file_path">): Promise<string | null> {
  // A file stored this session skips the read back out of the blob store, so it
  // resolves in a microtask instead of after a round trip through OPFS.
  const preview = blobPreview(att.id);
  if (preview) return URL.createObjectURL(preview);
  const stored = await fileBytes(att);
  if (!stored) return null;
  const open = fileOpener(att.id);
  if (!open) return URL.createObjectURL(stored);
  try {
    return URL.createObjectURL(await open(stored));
  } catch (err) {
    log.warn("An encrypted file couldn't be opened", err);
    return null;
  }
}

/** A file's bytes as they are stored: this device's copy, else a download that is then kept. */
export async function fileBytes(att: Pick<AttachmentRecord, "id" | "file_path">): Promise<Blob | null> {
  const cached = await blobStore.get(att.id);
  if (cached) return cached;
  if (!att.file_path || !online()) return null;
  try {
    log.info(`Attachment download → ${att.file_path}`);
    const { data, error } = await bucket().download(att.file_path);
    if (error || !data) {
      log.warn(`Attachment download failed: ${att.file_path}`, error);
      return null;
    }
    await blobStore.put(att.id, data);
    log.info(`Attachment downloaded ✓ ${att.file_path} (${data.size} bytes)`);
    return data;
  } catch (err) {
    log.warn(`Attachment download failed: ${att.file_path}`, err);
    return null;
  }
}

// --- Sweep: files without a row, rows without a file ---

const LIST_PAGE = 1000;
/** Rows asked about at once: their paths travel in the request's address. */
const ASK_SIZE = 50;
/** A file reaches the server before its row does, so a new one without a row is not old. */
const ORPHAN_AGE_MS = 24 * 60 * 60_000;

/** Everything under a folder. Throws rather than give part of it: what is missing here counts as lost. */
async function listAll(folder: string) {
  const all = [];
  for (;;) {
    const { data, error } = await bucket().list(folder, { limit: LIST_PAGE, offset: all.length });
    if (error) throw error;
    all.push(...data);
    if (data.length < LIST_PAGE) return all;
  }
}

/** Every file under `{userId}/{entityId}/`, with when it was stored. */
async function listUserFiles(userId: string): Promise<Map<string, number>> {
  const files = new Map<string, number>();
  for (const entity of await listAll(userId)) {
    for (const file of await listAll(`${userId}/${entity.name}`)) {
      if (file.id) files.set(`${userId}/${entity.name}/${file.name}`, Date.parse(file.created_at ?? ""));
    }
  }
  return files;
}

/**
 * Which of these files the server has a row for. It decides, not this device's rows:
 * those can be days old, or behind another device that is adding or deleting right now.
 */
async function withServerRow(paths: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  for (let i = 0; i < paths.length; i += ASK_SIZE) {
    const { data, error } = await createClient().from("attachments").select("file_path").in("file_path", paths.slice(i, i + ASK_SIZE));
    if (error) throw error;
    for (const row of data) found.add(row.file_path as string);
  }
  return found;
}

async function sweepFiles(): Promise<void> {
  if (!firstSyncDone || !online()) return;
  const userId = await getCurrentUserId();
  if (!userId) return;
  lastSweepAt = Date.now();

  try {
    const rows = await db.getAll<{ id: string; file_path: string; sync_state: string }>("SELECT id, file_path, sync_state FROM attachments WHERE file_path IS NOT NULL");
    const files = await listUserFiles(userId);

    // Lost: Storage should have them and doesn't. One deleted elsewhere has no row there, and stays gone.
    const missing = rows.filter((row) => row.sync_state === "synced" && !files.has(row.file_path));
    const wanted = await withServerRow(missing.map((row) => row.file_path));
    for (const { id, file_path } of missing) {
      if (!wanted.has(file_path) || !(await blobStore.has(id))) continue;
      log.warn(`Attachment missing from storage, uploading again: ${file_path}`);
      await db.execute("UPDATE attachments SET sync_state = 'pending' WHERE id = ?", [id]);
    }

    // Orphans: the row is gone, here and on the server.
    const old = [...files].filter(([, storedAt]) => Date.now() - storedAt > ORPHAN_AGE_MS).map(([path]) => path);
    const suspects = orphanPaths(old, rows.map((row) => row.file_path));
    const orphans = orphanPaths(suspects, await withServerRow(suspects));
    if (orphans.length === 0) return;
    log.info(`Attachment sweep → removing ${orphans.length} orphaned file(s)`, orphans);
    const { error } = await bucket().remove(orphans);
    if (error) throw error;
  } catch (error) {
    log.warn("Attachment sweep failed (will retry)", error);
  }
}

// --- Wiring ---

let uploadTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleUpload() {
  if (uploadTimer) clearTimeout(uploadTimer);
  uploadTimer = setTimeout(() => void enqueue(uploadPending), UPLOAD_DEBOUNCE_MS);
}
function scheduleSweep() {
  if (Date.now() - lastSweepAt < SWEEP_MIN_INTERVAL_MS) return;
  void enqueue(sweepFiles);
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  void persistStorage();
  db.onChangeWithCallback(
    {
      onChange: () => {
        scheduleUpload();
        scheduleSweep();
      },
    },
    { tables: ["attachments"], throttleMs: 500 },
  );
  window.addEventListener("online", () => {
    void enqueue(uploadPending);
    scheduleSweep();
  });
}

/** Local open: start watching and push any bytes left pending from a prior session. */
export function primeAttachmentsLocal(): void {
  start();
  void enqueue(uploadPending);
}

/** After the first cloud sync: uploads are safe, and the sweep can run. */
export async function syncAttachmentsAfterSync(): Promise<void> {
  start();
  try {
    await db.waitForFirstSync();
  } catch {
    return; // offline / aborted — nothing confirmed yet
  }
  firstSyncDone = true;
  await enqueue(uploadPending);
  void enqueue(sweepFiles);
}
