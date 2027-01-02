/**
 * The local FTS5 search index — a disposable cache built from the synced tables.
 *
 * It is never synced and never a source of truth: `resetLocalDatabase` or a
 * browser eviction wipes it and it rebuilds. Every path tolerates it being empty
 * or missing. One row per navigable entity (note page, task, bookmark, quote,
 * event, day with a journal). A single `db.onChange` reconciler is the sole maintainer — no per-write
 * hooks — so inserts/updates/deletes from local edits *and* remote sync all land.
 *
 * Note pages are special: their body lives in nested ProseMirror JSON across many
 * blocks, so we derive it in JS (`deriveNotePage`). Every note edit bumps the
 * page's `updated_at` (see `createNoteBlocks` / the persister's `onPersisted`), so
 * that alone tells of block adds, edits, and deletes alike.
 *
 * `search_seen` keeps the `updated_at` each item had when it was indexed. An item is
 * read again when its own differs, not when it is newer: an edit made offline on
 * another device can arrive late, with an older time than what is already here.
 */

import { articleId } from "@/lib/bookmarks/article";
import { db } from "@/lib/powersync/db";
import { yieldToUI } from "@/lib/shared/utils";
import { logger as log } from "@/lib/shared/logger";
import {
  deriveBlockEntity,
  deriveJournalPage,
  deriveNotePage,
  deriveOccurrence,
  deriveTask,
  type BlockEntityKind,
  type OccurrenceDoc,
  type SearchDoc,
} from "./derive-text";

// Raise it when `derive-text.ts` or the tables change: a stored index with another
// number is cleared and rebuilt on the next open.
const SCHEMA_VERSION = 6;
const RECONCILE_DEBOUNCE_MS = 750;
const NOTE_BATCH = 100;
// Ids named in one statement: well under SQLite's cap on bound values.
const ID_BATCH = 500;
// Keep the "building" state on screen at least this long so a fast build still
// paints a visible sweep instead of the emits coalescing into one "ready" frame.
const MIN_BUILDING_MS = 1200;

/** Minimal executor shape shared by `db` and a write transaction. */
type Executor = { execute: (sql: string, params?: unknown[]) => Promise<unknown> };

// --- Public progress store (framework-agnostic; React subscribes via a hook) ---

export type SearchIndexStatus = "idle" | "building" | "ready" | "unavailable";
export type SearchIndexSnapshot = { status: SearchIndexStatus; done: number; total: number };

const IDLE: SearchIndexSnapshot = { status: "idle", done: 0, total: 0 };
let snapshot: SearchIndexSnapshot = IDLE;
const listeners = new Set<() => void>();

export function subscribeSearchIndex(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function getSearchIndexSnapshot(): SearchIndexSnapshot {
  return snapshot;
}
export function getSearchIndexServerSnapshot(): SearchIndexSnapshot {
  return IDLE;
}
function emit(next: Partial<SearchIndexSnapshot>) {
  const merged = { ...snapshot, ...next };
  if (merged.status === snapshot.status && merged.done === snapshot.done && merged.total === snapshot.total) return;
  snapshot = merged;
  listeners.forEach((l) => l());
}

// --- Engine state ---

let available = false;
let backfillDone = false;

/** True once the index is built and usable; the query layer falls back to JS otherwise. */
export function isSearchIndexReady(): boolean {
  return available && backfillDone;
}

// Serialize every writer (backfill + reconcile) so two runs never interleave.
let chain: Promise<unknown> = Promise.resolve();
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const next = chain.catch(() => {}).then(fn);
  chain = next.catch(() => {});
  return next as Promise<T>;
}

// --- SQL fragments ---

const NOTE_PAGE_FILTER = "json_extract(properties, '$.kind') IS NULL AND deleted_at IS NULL";
const JOURNAL_PAGE_FILTER = "json_extract(properties, '$.kind') = 'journal' AND deleted_at IS NULL";
const PAGE_FILTER = `((${NOTE_PAGE_FILTER}) OR (${JOURNAL_PAGE_FILTER}))`;
const PAGE_SELECT = "SELECT id, updated_at, title, json_extract(properties, '$.kind') = 'journal' AS journal FROM pages";
// Top-level tasks only — subtasks aren't independently navigable and would leave
// dangling hits in surfaces that list only parent tasks.
const TASK_FILTER = "state != 'trashed' AND parent_id IS NULL";
// `CROSS JOIN` makes SQLite start at the few system pages; on its own it reads every block.
// bookmark/quote/event *entities*. On the events page only `type='event'` blocks
// are entities — `type='occurrence'` blocks are logged instances (indexed
// separately in occurrence_index), so exclude them here.
const SYS_BLOCK_JOIN =
  "pages p CROSS JOIN blocks b ON b.page_id = p.id WHERE b.deleted_at IS NULL AND json_extract(p.properties, '$.kind') IN ('bookmark','quote','event') AND (json_extract(p.properties, '$.kind') != 'event' OR b.type = 'event')";
const BLOCK_SELECT = "SELECT b.id AS id, b.updated_at AS updated_at, b.content AS content, json_extract(p.properties, '$.kind') AS kind";
const OCC_SELECT = "SELECT b.id AS id, b.updated_at AS updated_at, b.content AS content";
// Logged occurrences: `type='occurrence'` blocks on the events system page.
const OCC_JOIN =
  "pages p CROSS JOIN blocks b ON b.page_id = p.id WHERE b.deleted_at IS NULL AND json_extract(p.properties, '$.kind') = 'event' AND b.type = 'occurrence'";

/** Whether a row has changed since it was indexed, or never was. */
const changedSql = (table: string) => `NOT EXISTS (SELECT 1 FROM search_seen s WHERE s.id = ${table}.id AND s.updated_at IS ${table}.updated_at)`;
/** The notes the index doesn't have as they are now. */
export const CHANGED_NOTES_SQL = `SELECT id FROM pages WHERE ${NOTE_PAGE_FILTER} AND ${changedSql("pages")}`;

type Seen = { id: string; updated_at: string | null };
type TaskRow = Seen & { title: string | null; link: string | null };
type BlockRow = Seen & { content: string | null; kind: BlockEntityKind };
type PageRow = Seen & { title: string | null; journal: number | null };
type OccurrenceRow = Seen & { content: string | null };

/** Space-joined tag names per entity, resolved from entity_tags → tags. Fed into
 * the derive functions so aux is searchable by tag name. */
async function tagNamesByEntity(ids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (ids.length === 0) return map;
  const rows = await db.getAll<{ entity_id: string; name: string | null }>(
    `SELECT et.entity_id AS entity_id, t.name AS name
     FROM entity_tags et JOIN tags t ON t.id = et.tag_id
     WHERE et.entity_id IN (${ids.map(() => "?").join(",")})`,
    ids,
  );
  for (const r of rows) {
    if (!r.entity_id || !r.name) continue;
    const cur = map.get(r.entity_id);
    map.set(r.entity_id, cur ? `${cur} ${r.name}` : r.name);
  }
  return map;
}

async function getMeta(key: string): Promise<string | null> {
  const row = await db.getOptional<{ value: string }>("SELECT value FROM search_meta WHERE key = ?", [key]);
  return row?.value ?? null;
}
async function setMeta(ctx: Executor, key: string, value: string): Promise<void> {
  await ctx.execute(
    "INSERT INTO search_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [key, value],
  );
}
async function count(sql: string, params: unknown[] = []): Promise<number> {
  const row = await db.getOptional<{ n: number }>(sql, params);
  return row?.n ?? 0;
}
/** Note what was indexed, as it was when it was read: a change made since then still shows as one. */
async function markSeen(ctx: Executor, rows: Seen[]): Promise<void> {
  await ctx.execute(
    "INSERT OR REPLACE INTO search_seen (id, updated_at) SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?)",
    [JSON.stringify(rows.map((row) => [row.id, row.updated_at]))],
  );
}

/** Drop the rows held for these ids. The id columns have no index, so each statement reads the whole table: many ids go in one. */
async function deleteRows(ctx: Executor, table: "search_index" | "occurrence_index", column: string, ids: string[]): Promise<void> {
  for (let i = 0; i < ids.length; i += ID_BATCH) {
    const batch = ids.slice(i, i + ID_BATCH);
    await ctx.execute(`DELETE FROM ${table} WHERE ${column} IN (${batch.map(() => "?").join(",")})`, batch);
  }
}

async function upsertDocs(ctx: Executor, docs: SearchDoc[]): Promise<void> {
  // fts5 has no UPSERT: delete the prior rows, then insert.
  await deleteRows(ctx, "search_index", "entity_id", docs.map((d) => d.id));
  for (const d of docs) {
    if (!d.title && !d.body) continue;
    await ctx.execute(
      "INSERT INTO search_index (kind, entity_id, title, body, aux) VALUES (?, ?, ?, ?, ?)",
      [d.kind, d.id, d.title, d.body, d.aux],
    );
  }
}

async function upsertOccurrences(ctx: Executor, docs: OccurrenceDoc[]): Promise<void> {
  await deleteRows(ctx, "occurrence_index", "occ_id", docs.map((d) => d.occId));
  for (const d of docs) {
    await ctx.execute(
      "INSERT INTO occurrence_index (occ_id, thing_id, thing_kind, at, action, place, note) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [d.occId, d.thingId, d.thingKind, d.at, d.action, d.place, d.note],
    );
  }
}

/** Drop index rows whose source entity no longer exists — the only delete path. */
async function pruneOrphans(ctx: Executor): Promise<void> {
  await ctx.execute(
    `DELETE FROM search_seen WHERE id NOT IN (
       SELECT id FROM tasks WHERE ${TASK_FILTER}
       UNION ALL SELECT id FROM pages WHERE ${PAGE_FILTER}
       UNION ALL SELECT b.id FROM ${SYS_BLOCK_JOIN}
       UNION ALL SELECT b.id FROM ${OCC_JOIN}
     )`,
  );
  await ctx.execute("DELETE FROM search_index WHERE entity_id NOT IN (SELECT id FROM search_seen)");
  await ctx.execute("DELETE FROM occurrence_index WHERE occ_id NOT IN (SELECT id FROM search_seen)");
}

/** The pages' search rows. Their blocks are read a batch of pages at a time, not a query for each page. */
async function derivePages(pages: PageRow[], tagNames: Map<string, string>): Promise<SearchDoc[]> {
  const docs: SearchDoc[] = [];
  for (let i = 0; i < pages.length; i += NOTE_BATCH) {
    const batch = pages.slice(i, i + NOTE_BATCH);
    const rows = await db.getAll<{ page_id: string; content: string | null }>(
      `SELECT page_id, content FROM blocks WHERE page_id IN (${batch.map(() => "?").join(",")}) ORDER BY sort_rank`,
      batch.map((p) => p.id),
    );
    const contents = new Map<string, Array<string | null>>();
    for (const row of rows) {
      const held = contents.get(row.page_id);
      if (held) held.push(row.content);
      else contents.set(row.page_id, [row.content]);
    }
    for (const page of batch) {
      const blocks = contents.get(page.id) ?? [];
      docs.push(page.journal ? deriveJournalPage(page, blocks) : deriveNotePage(page, blocks, tagNames.get(page.id) ?? ""));
    }
  }
  return docs;
}

/** The search rows of bookmarks, quotes and events. A bookmark's holds its saved article too. */
async function deriveBlocks(blocks: BlockRow[], tagNames: Map<string, string>): Promise<SearchDoc[]> {
  const docs: SearchDoc[] = [];
  for (let i = 0; i < blocks.length; i += NOTE_BATCH) {
    const batch = blocks.slice(i, i + NOTE_BATCH);
    const articles = new Map(batch.filter((b) => b.kind === "bookmark").map((b) => [articleId(b.id), b.id]));
    const texts = new Map<string | undefined, string | null>();
    if (articles.size > 0) {
      const rows = await db.getAll<{ id: string; content: string | null }>(
        `SELECT id, content FROM blocks WHERE id IN (${[...articles].map(() => "?").join(",")})`,
        [...articles.keys()],
      );
      for (const row of rows) texts.set(articles.get(row.id), row.content);
    }
    docs.push(...batch.map((b) => deriveBlockEntity(b.kind, b, tagNames.get(b.id) ?? "", texts.get(b.id))));
  }
  return docs;
}

// --- DDL + probe ---

/**
 * Probe FTS5, create the tables, and read prior build state. Safe to call on
 * every local open (idempotent). Sets `available`/`backfillDone` and seeds the
 * progress snapshot. Never throws — a missing FTS5 just leaves search on the JS
 * fallback.
 */
export async function ensureSearchIndex(): Promise<void> {
  try {
    await db.execute("CREATE VIRTUAL TABLE IF NOT EXISTS _fts_probe USING fts5(x)");
    await db.execute("DROP TABLE IF EXISTS _fts_probe");
  } catch (err) {
    available = false;
    backfillDone = false;
    emit({ status: "unavailable" });
    log.warn("FTS5 unavailable — search falls back to in-memory matching", err);
    return;
  }

  available = true;
  await db.execute(
    `CREATE VIRTUAL TABLE IF NOT EXISTS search_index USING fts5(
       kind UNINDEXED, entity_id UNINDEXED, title, body, aux,
       tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3'
     )`,
  );
  await db.execute(
    `CREATE VIRTUAL TABLE IF NOT EXISTS occurrence_index USING fts5(
       occ_id UNINDEXED, thing_id UNINDEXED, thing_kind UNINDEXED, at UNINDEXED,
       action, place, note,
       tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3'
     )`,
  );
  await db.execute("CREATE TABLE IF NOT EXISTS search_meta (key TEXT PRIMARY KEY, value TEXT)");
  await db.execute("CREATE TABLE IF NOT EXISTS search_seen (id TEXT PRIMARY KEY, updated_at TEXT) WITHOUT ROWID");

  const version = await getMeta("schema_version");
  if (version !== String(SCHEMA_VERSION)) {
    // Fresh or stale schema — clear and force a rebuild.
    await db.execute("DELETE FROM search_index");
    await db.execute("DELETE FROM occurrence_index");
    await db.execute("DELETE FROM search_seen");
    await db.writeTransaction(async (tx) => {
      await setMeta(tx, "backfill_done", "0");
      await setMeta(tx, "backfill_cursor", "0");
    });
    backfillDone = false;
  } else {
    backfillDone = (await getMeta("backfill_done")) === "1";
  }
  emit({ status: backfillDone ? "ready" : "idle" });
}

// --- Incremental reconcile ---

/**
 * The tags whose names changed since the index last read them, and every name as
 * it is now. An item's row stores its tags' names, and a rename touches neither
 * the item nor its links, so it has to be looked for. (A tag coming or
 * going does touch the item: see `entity-tags.ts`.)
 */
async function renamedTags(): Promise<{ ids: string[]; names: string }> {
  const rows = await db.getAll<{ id: string; name: string | null }>("SELECT id, name FROM tags ORDER BY id");
  const names = JSON.stringify(Object.fromEntries(rows.map((r) => [r.id, r.name ?? ""])));
  const stored = await getMeta("tag_names");
  if (stored === null || stored === names) return { ids: [], names };
  const before = JSON.parse(stored) as Record<string, string>;
  return { ids: rows.filter((r) => r.id in before && before[r.id] !== (r.name ?? "")).map((r) => r.id), names };
}

async function reconcileNow(): Promise<void> {
  if (!available || !backfillDone) return;
  // A failure marks nothing as seen, so the next run reads the same rows again.
  try {
    const renamed = await renamedTags();
    const changed = (table: string) =>
      renamed.ids.length
        ? `(${changedSql(table)} OR ${table}.id IN (SELECT entity_id FROM entity_tags WHERE tag_id IN (${renamed.ids.map(() => "?").join(",")})))`
        : changedSql(table);

    const tasks = await db.getAll<TaskRow>(
      `SELECT id, updated_at, title, link FROM tasks WHERE ${TASK_FILTER} AND ${changed("tasks")}`,
      renamed.ids,
    );
    const blocks = await db.getAll<BlockRow>(
      `${BLOCK_SELECT} FROM ${SYS_BLOCK_JOIN} AND ${changed("b")}`,
      renamed.ids,
    );
    const pages = await db.getAll<PageRow>(
      `${PAGE_SELECT} WHERE ${PAGE_FILTER} AND ${changed("pages")}`,
      renamed.ids,
    );
    const occ = await db.getAll<OccurrenceRow>(`${OCC_SELECT} FROM ${OCC_JOIN} AND ${changedSql("b")}`);

    const tagNames = await tagNamesByEntity([...tasks, ...blocks, ...pages].map((r) => r.id));
    const docs: SearchDoc[] = [
      ...tasks.map((t) => deriveTask(t, tagNames.get(t.id) ?? "")),
      ...(await deriveBlocks(blocks, tagNames)),
      ...(await derivePages(pages, tagNames)),
    ];

    await db.writeTransaction(async (tx) => {
      await upsertDocs(tx, docs);
      await upsertOccurrences(tx, occ.map(deriveOccurrence));
      await markSeen(tx, [...tasks, ...blocks, ...pages, ...occ]);
      await pruneOrphans(tx);
      await setMeta(tx, "tag_names", renamed.names);
    });
  } catch (err) {
    log.warn("Search index update failed", err);
  }
}

// --- Full backfill (first build; batched, resumable, progress-reporting) ---

async function backfill(): Promise<void> {
  if (!available) return;
  emit({ status: "building", done: 0, total: 0 });
  const buildingStartedAt = Date.now();
  try {
    const { names: tagNames } = await renamedTags();
    const totalNotes = await count(`SELECT count(*) AS n FROM pages WHERE ${PAGE_FILTER}`);
    const totalTasks = await count(`SELECT count(*) AS n FROM tasks WHERE ${TASK_FILTER}`);
    const totalBlocks = await count(`SELECT count(*) AS n FROM ${SYS_BLOCK_JOIN}`);
    const totalOcc = await count(`SELECT count(*) AS n FROM ${OCC_JOIN}`);
    const total = totalNotes + totalTasks + totalBlocks + totalOcc;
    let done = 0;
    emit({ status: "building", done, total });

    // Tasks + system blocks are light — one query, one write each.
    const tasks = await db.getAll<TaskRow>(`SELECT id, updated_at, title, link FROM tasks WHERE ${TASK_FILTER}`);
    const taskTags = await tagNamesByEntity(tasks.map((t) => t.id));
    await db.writeTransaction(async (tx) => {
      await upsertDocs(tx, tasks.map((t) => deriveTask(t, taskTags.get(t.id) ?? "")));
      await markSeen(tx, tasks);
    });
    done += tasks.length;
    emit({ done });

    const blocks = await db.getAll<BlockRow>(`${BLOCK_SELECT} FROM ${SYS_BLOCK_JOIN}`);
    const blockTags = await tagNamesByEntity(blocks.map((b) => b.id));
    const blockDocs = await deriveBlocks(blocks, blockTags);
    await db.writeTransaction(async (tx) => {
      await upsertDocs(tx, blockDocs);
      await markSeen(tx, blocks);
    });
    done += blocks.length;
    emit({ done });

    // Notes are heavy (per-page block aggregation) — paginate + persist a cursor
    // so a mobile background/kill mid-build resumes instead of restarting.
    let offset = parseInt((await getMeta("backfill_cursor")) ?? "0", 10) || 0;
    done += Math.min(offset, totalNotes);
    emit({ done });
    for (;;) {
      const pageRows = await db.getAll<PageRow>(
        `${PAGE_SELECT} WHERE ${PAGE_FILTER} ORDER BY id LIMIT ? OFFSET ?`,
        [NOTE_BATCH, offset],
      );
      if (pageRows.length === 0) break;
      const docs = await derivePages(pageRows, await tagNamesByEntity(pageRows.map((p) => p.id)));
      await db.writeTransaction(async (tx) => {
        await upsertDocs(tx, docs);
        await markSeen(tx, pageRows);
      });
      offset += pageRows.length;
      done += pageRows.length;
      await setMeta(db, "backfill_cursor", String(offset));
      emit({ done });
      await yieldToUI();
    }

    // Occurrences — batched parses (can be many); idempotent, so a resume just
    // reprocesses them.
    for (let occOffset = 0; ; occOffset += NOTE_BATCH) {
      const occRows = await db.getAll<OccurrenceRow>(
        `${OCC_SELECT} FROM ${OCC_JOIN} ORDER BY b.id LIMIT ? OFFSET ?`,
        [NOTE_BATCH, occOffset],
      );
      if (occRows.length === 0) break;
      await db.writeTransaction(async (tx) => {
        await upsertOccurrences(tx, occRows.map(deriveOccurrence));
        await markSeen(tx, occRows);
      });
      done += occRows.length;
      emit({ done });
      await yieldToUI();
    }

    await db.writeTransaction(async (tx) => {
      await pruneOrphans(tx);
      await setMeta(tx, "tag_names", tagNames);
      await setMeta(tx, "schema_version", String(SCHEMA_VERSION));
      await setMeta(tx, "backfill_done", "1");
      await setMeta(tx, "backfill_cursor", "0");
    });
    backfillDone = true;
    if (total > 0) {
      // Show 100% and hold briefly so the sweep is actually seen.
      emit({ status: "building", done: total, total });
      const remaining = Math.max(0, MIN_BUILDING_MS - (Date.now() - buildingStartedAt));
      if (remaining > 0) await new Promise((r) => setTimeout(r, remaining));
    }
    emit({ status: "ready", done: total, total });
    log.info(`Search index built (${total} entities)`);
  } catch (err) {
    // Leave backfillDone false so the next open retries; search stays on fallback.
    emit({ status: "idle" });
    log.error("Search index backfill failed", err);
  }
}

/**
 * Index a note as it is now, and drop what the index still held of its old words.
 * FTS5 only marks a deleted row, and keeps its words until its parts are merged.
 */
export async function forgetNoteText(pageId: string): Promise<void> {
  if (!available) return;
  await enqueue(async () => {
    const page = await db.getOptional<PageRow>(`${PAGE_SELECT} WHERE id = ? AND ${PAGE_FILTER}`, [pageId]);
    await db.execute("DELETE FROM search_index WHERE entity_id = ?", [pageId]);
    if (page) await upsertDocs(db, await derivePages([page], await tagNamesByEntity([pageId])));
    await db.execute("INSERT INTO search_index(search_index) VALUES ('optimize')");
  });
}

/**
 * Drop the index so the next open rebuilds it from scratch. Called by
 * `resetLocalDatabase` — the search tables aren't PowerSync-managed, so a plain
 * `disconnectAndClear` leaves them (and their "already built" flag) intact.
 */
export async function resetSearchIndex(): Promise<void> {
  try {
    await db.execute("DROP TABLE IF EXISTS search_index");
    await db.execute("DROP TABLE IF EXISTS occurrence_index");
    await db.execute("DROP TABLE IF EXISTS search_meta");
    await db.execute("DROP TABLE IF EXISTS search_seen");
  } catch (err) {
    log.warn("Failed to drop search index during reset", err);
  }
  backfillDone = false;
  emit({ status: "idle", done: 0, total: 0 });
}

// --- Lifecycle entry points (called from db.ts) ---

let reconcilerStarted = false;
let reconcileTimer: ReturnType<typeof setTimeout> | null = null;
// In-flight guard so the two entry points below never kick a second backfill
// while the first is still running (they both read backfillDone, set only at end).
let building = false;

/** Start watching for edits, then build the index if it isn't built, else catch it up. */
async function watchAndCatchUp(): Promise<void> {
  if (!reconcilerStarted) {
    reconcilerStarted = true;
    db.onChangeWithCallback(
      {
        onChange: () => {
          if (!backfillDone) return;
          if (reconcileTimer) clearTimeout(reconcileTimer);
          reconcileTimer = setTimeout(() => void enqueue(reconcileNow), RECONCILE_DEBOUNCE_MS);
        },
      },
      { tables: ["pages", "blocks", "tasks", "tags"], throttleMs: 500 },
    );
  }
  if (backfillDone) {
    await enqueue(reconcileNow);
    return;
  }
  if (building) return;
  building = true;
  try {
    await enqueue(backfill);
    // Anything changed while it was built.
    await enqueue(reconcileNow);
  } finally {
    building = false;
  }
}

/**
 * Local open: start watching for edits and make the index usable immediately.
 * A returning user's data is already local (synced in a prior session), so we
 * build right away rather than waiting for a sync — a schema bump or a wiped
 * index rebuilds on the next launch, no manual reset needed. First-ever users
 * start empty; the reconciler indexes rows as the first sync streams them in.
 */
export async function primeSearchIndexLocal(): Promise<void> {
  if (available) await watchAndCatchUp();
}

/**
 * After the first cloud sync: a safety net for the first-ever launch (empty at
 * local-open time). Builds if it still hasn't, else catches up. No-op once built.
 */
export async function buildSearchIndexAfterSync(): Promise<void> {
  if (!available) return;
  try {
    await db.waitForFirstSync();
  } catch {
    /* offline / aborted — nothing to build yet */
  }
  await watchAndCatchUp();
}
