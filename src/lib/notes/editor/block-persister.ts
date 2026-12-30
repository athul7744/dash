/**
 * Persists the single-document editor to the per-block `blocks` rows and keeps
 * the open document reconciled with remote (PowerSync) changes.
 *
 * Save path: debounce → `decomposeDoc(getDoc())` → `diffBlocks` against the
 * last-persisted snapshot → apply INSERT/UPDATE/DELETE in one transaction, with
 * per-block `reconcileNoteBlockEdges`. On success the snapshot advances; on
 * failure it is retained and a timed save tries again after the same pause.
 * Net-zero diffs write nothing.
 *
 * Remote path: when there is no pending local work, re-assemble the document
 * from the incoming rows and replace the doc without touching history
 * (`addToHistory: false`). While the user has unsaved local edits, remote
 * changes are deferred (local-dirty precedence) and applied on the next idle
 * reconcile — sufficient for the single-user-per-account sync model.
 */

import type { Editor, JSONContent } from "@tiptap/core";
import { Selection } from "@tiptap/pm/state";

import { db } from "@/lib/powersync/db";
import { getCurrentUserId } from "@/lib/shared/auth";
import { SQL_UTC_NOW_EXPRESSION } from "@/lib/shared/debounced-update";
import { logger } from "@/lib/shared/logger";
import { deleteNotePage, reconcileNoteBlockEdges } from "@/lib/notes/notes";
import { deleteEntityAttachments } from "@/lib/storage/attachments";
import { extractNoteText, normalizeNoteDocument, serializeNoteDocument } from "@/lib/notes/notes-content";

import { assembleDoc, decomposeDoc, type BlockDocumentRow } from "./block-document";
import { diffBlocks, type BlockWrite, type PersistedBlock } from "./block-diff";

/** A pause this long saves the note. */
const DEBOUNCE_MS = 2_000;
/** Writing on without a pause still saves this often: a crash gives no time to save. */
const MAX_WAIT_MS = 10_000;

export interface BlockPersisterConfig {
  getDoc: () => JSONContent;
  debounceMs?: number;
  onPersisted?: () => Promise<void> | void;
  /**
   * Called once, immediately before the first real block write, to guarantee
   * the parent page row exists. Lets a page be created lazily (on first
   * keystroke) instead of eagerly — so an opened-but-never-typed editor
   * persists nothing. Must be idempotent.
   */
  ensurePage?: () => Promise<void>;
  /**
   * When the document becomes empty, delete the whole page instead of persisting
   * a blank block. For lightweight, disposable surfaces like a daily journal:
   * clearing an entry removes it (no orphan empty pages, and it sidesteps the
   * delete-then-reinsert churn that can collide on ps_data ids).
   */
  deleteWhenEmpty?: boolean;
  /**
   * Saves the changes somewhere other than `blocks`: a locked note's go into its
   * encrypted text. `before` is what they were made on.
   */
  save?: (writes: BlockWrite[], before: ReadonlyMap<string, PersistedBlock>) => Promise<void>;
}

/** A document that is a single block with no text — the untouched starter. */
function isEmptyDoc(decomposed: { content: string }[]): boolean {
  if (decomposed.length === 0) return true;
  if (decomposed.length > 1) return false;
  return extractNoteText(decomposed[0].content) === "";
}

const EMPTY_LINE = serializeNoteDocument({ type: "doc", content: [{ type: "paragraph" }] });

/** Live persisters, so what they hold can be saved when the app goes away. */
const activePersisters = new Set<BlockDocumentPersister>();

/** Whether closing the tab now would lose something written in an open editor. */
export function hasUnsavedBlockEdits(): boolean {
  return [...activePersisters].some((persister) => persister.hasUnsavedEdits());
}

/** Flush every mounted single-editor persister. */
export function flushAllBlockDocumentPersisters(): Promise<void> {
  // Awaitable, because a caller may need the rows to exist before its own next
  // write — an image's `attachments` row has to follow its `blocks` row, or the
  // server refuses it. Leaving the page and the adopt pass ignore the promise.
  return Promise.all([...activePersisters].map((persister) => persister.flush())).then(() => undefined);
}

/**
 * Saves a note's open editor and then keeps it from writing again, while the note's
 * text is moved elsewhere: a late save would put plain words back. Call the result
 * to let it write again, if the move fails.
 */
export async function stopSavingBlocks(pageId: string): Promise<() => void> {
  const persisters = [...activePersisters].filter((persister) => persister.pageId === pageId);
  // Again while there is more: something can be typed during the save itself.
  for (let tries = 0; tries < 5; tries++) {
    await Promise.all(persisters.map((persister) => persister.flush()));
    if (!persisters.some((persister) => persister.hasUnsavedEdits())) break;
  }
  for (const persister of persisters) persister.setStopped(true);
  return () => persisters.forEach((persister) => persister.setStopped(false));
}

export class BlockDocumentPersister {
  readonly pageId: string;
  private getDoc: () => JSONContent;
  private debounceMs: number;
  private onPersisted?: () => Promise<void> | void;
  private ensurePage?: () => Promise<void>;
  private deleteWhenEmpty: boolean;
  private save?: BlockPersisterConfig["save"];
  private stopped = false;
  private pageEnsured = false;

  /** Last state we believe is in the DB. Source of truth for the diff. */
  private snapshot = new Map<string, PersistedBlock>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** When the oldest change still in memory was made. */
  private changedAt: number | null = null;
  /** Serializes writes: each persist waits for the previous one to finish. */
  private queue: Promise<void> = Promise.resolve();
  /**
   * Whether a baseline has been established. A persister that has never
   * hydrated has an empty snapshot, so diffing would treat every block as new
   * and INSERT it — colliding with the existing rows. It must not write until
   * hydrated. (An empty baseline from an empty page is still "hydrated": the
   * lazy starter block legitimately INSERTs on first content.)
   */
  private hydrated = false;

  constructor(pageId: string, config: BlockPersisterConfig) {
    this.pageId = pageId;
    this.getDoc = config.getDoc;
    this.debounceMs = config.debounceMs ?? DEBOUNCE_MS;
    this.onPersisted = config.onPersisted;
    this.ensurePage = config.ensurePage;
    this.deleteWhenEmpty = config.deleteWhenEmpty ?? false;
    this.save = config.save;
    activePersisters.add(this);
  }

  /**
   * Seed the snapshot from the raw row set (no write). Test-only convenience;
   * production seeds via `hydrateFromDoc` (the editor's own serialization).
   */
  hydrate(rows: BlockDocumentRow[]) {
    // Content in the same canonical form `decomposeDoc` emits.
    this.snapshot = new Map(
      rows.map((row) => [
        row.id,
        { blockId: row.id, parentId: row.parent_block_id, type: row.type, content: serializeNoteDocument(normalizeNoteDocument(row.content)), sortRank: row.sort_rank },
      ]),
    );
    this.hydrated = true;
  }

  /**
   * Seed the snapshot from the editor's OWN serialization of the loaded rows.
   * The editor's schema may normalize content slightly differently from
   * `normalizeNoteDocument`, so baselining from the document (not the raw rows)
   * prevents an unedited block from looking "changed" on first flush.
   */
  hydrateFromDoc(doc: JSONContent, rows: BlockDocumentRow[]) {
    this.snapshot = this.buildSnapshotFromDoc(doc, rows);
    this.hydrated = true;
  }

  /**
   * Snapshot keyed by block id: content/type/parent from the doc, ranks from
   * rows. Only blocks that ALREADY exist as a DB row are baselined — a block the
   * id-plugin stamped on mount but that has no row yet (the empty-page starter,
   * or the extra blocks a legacy `taskList` row expands into) must NOT be
   * baselined, or its first real content diffs to an `UPDATE … WHERE id=?` that
   * matches zero rows and is silently lost. Leaving it out lets it fall through
   * to an `INSERT` on the first flush.
   */
  private buildSnapshotFromDoc(doc: JSONContent, rows: BlockDocumentRow[]): Map<string, PersistedBlock> {
    const rankById = new Map(rows.map((r) => [r.id, r.sort_rank]));
    const map = new Map<string, PersistedBlock>();
    for (const block of decomposeDoc(doc)) {
      if (!block.blockId) continue; // never baseline an unstamped block
      const sortRank = rankById.get(block.blockId);
      if (sortRank === undefined) continue; // stamped but unpersisted → let it INSERT
      map.set(block.blockId, {
        blockId: block.blockId,
        parentId: block.parentId,
        type: block.type,
        content: block.content,
        sortRank,
      });
    }
    return map;
  }

  /** Block ids whose current document state differs from what's persisted. */
  private dirtyBlockIds(): Set<string> {
    const dirty = new Set<string>();
    const decomposed = decomposeDoc(this.getDoc());
    const seen = new Set<string>();
    for (const block of decomposed) {
      seen.add(block.blockId);
      const prev = this.snapshot.get(block.blockId);
      if (!prev || prev.content !== block.content || prev.type !== block.type || prev.parentId !== block.parentId) {
        dirty.add(block.blockId);
      }
    }
    for (const id of this.snapshot.keys()) if (!seen.has(id)) dirty.add(id);
    return dirty;
  }

  hasPendingWrites(): boolean {
    return this.timer !== null || this.dirtyBlockIds().size > 0;
  }

  /**
   * Whether there is something a person would miss. Narrower than
   * `hasPendingWrites`: the id plugin stamps an empty page's starter block, which
   * is a write to come but not an edit.
   */
  hasUnsavedEdits(): boolean {
    if (!this.hydrated || this.stopped) return false;
    const dirty = this.dirtyBlockIds();
    if (dirty.size === 0) return false;
    if ([...dirty].some((id) => this.snapshot.has(id))) return true;
    return !isEmptyDoc(decomposeDoc(this.getDoc()).filter((block) => dirty.has(block.blockId)));
  }

  setStopped(stopped: boolean) {
    this.stopped = stopped;
    // What was typed meanwhile was not saved, and nothing else would.
    if (!stopped && activePersisters.has(this) && this.hasUnsavedEdits()) this.markChanged();
  }

  /** Schedule a debounced flush (call on every editor update). */
  markChanged() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.changedAt ??= Date.now();
    const left = this.changedAt + MAX_WAIT_MS - Date.now();
    this.timer = setTimeout(() => {
      // A save that failed has nobody to tell. Try again, unless the editor has gone.
      this.persist().catch((error) => {
        logger.error("Failed to save a note", error);
        if (activePersisters.has(this)) this.markChanged();
      });
    }, Math.max(0, Math.min(this.debounceMs, left)));
  }

  /** Flush immediately (e.g. on page leave). */
  async flush() {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    await this.persist();
  }

  private persist(): Promise<void> {
    this.timer = null;
    this.changedAt = null;
    // Serialize: wait for any in-flight write (success OR failure) to settle,
    // then run. This means a debounce fire or flush() that lands mid-write is
    // never dropped — it re-reads the current doc and writes what's left.
    const run = this.queue.then(
      () => this.runPersist(),
      () => this.runPersist(),
    );
    // Keep the stored chain non-rejecting so the next persist still runs; the
    // returned promise still surfaces the error to flush()'s caller.
    this.queue = run.catch(() => {});
    return run;
  }

  private async runPersist(): Promise<void> {
    // Never write from an un-baselined persister — its empty snapshot would diff
    // every existing block to an INSERT and collide (UNIQUE blocks.id).
    if (!this.hydrated || this.stopped) return;

    // Ignore any block that still lacks a stable id (a transient empty starter
    // block before its real rows arrive) — never write "" as a uuid.
    const decomposed = decomposeDoc(this.getDoc()).filter((b) => b.blockId);

    // Disposable surfaces (journal): an emptied entry deletes its page outright,
    // rather than persisting a blank block or churning delete+reinsert (which can
    // collide on ps_data ids). Only once there's something to remove.
    if (this.deleteWhenEmpty && isEmptyDoc(decomposed) && (this.snapshot.size > 0 || this.pageEnsured)) {
      await deleteNotePage(this.pageId);
      this.snapshot = new Map();
      this.pageEnsured = false;
      await this.onPersisted?.();
      return;
    }

    const { writes, next } = diffBlocks(decomposed, this.snapshot);
    if (writes.length === 0) return;

    // Lazy pages: don't materialize the page (or write its stamped-but-empty
    // starter block) until there's real content. The block-id plugin stamps the
    // empty starter with an id on mount, which otherwise looks like a first
    // write. Once the page exists, subsequent empties (e.g. deleting all text)
    // still persist normally.
    if (this.ensurePage && !this.pageEnsured && isEmptyDoc(decomposed)) return;
    // A page whose rows are gone (locked, or deleted elsewhere) gets no empty line back.
    if (this.snapshot.size === 0 && decomposed.every((block) => block.content === EMPTY_LINE)) return;

    if (this.save) {
      await this.save(writes, this.snapshot);
      this.snapshot = next;
      return;
    }

    // Materialize the page before its first block write (lazy creation).
    if (!this.pageEnsured && this.ensurePage) {
      await this.ensurePage();
      this.pageEnsured = true;
    }
    const userId = await getCurrentUserId();
    await db.writeTransaction(async (tx) => {
      for (const write of writes) {
        if (write.op === "insert") {
          const { blockId, parentId, type, content, sortRank } = write.row;
          await tx.execute(
            `INSERT INTO blocks (id, user_id, page_id, parent_block_id, type, content, sort_rank, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ${SQL_UTC_NOW_EXPRESSION})`,
            [blockId, userId, this.pageId, parentId, type, content, sortRank],
          );
          await reconcileNoteBlockEdges(blockId, JSON.parse(content), tx);
        } else if (write.op === "update") {
          const { blockId, parentId, type, content, sortRank } = write.row;
          await tx.execute(
            `UPDATE blocks SET content = ?, type = ?, parent_block_id = ?, sort_rank = ?, updated_at = ${SQL_UTC_NOW_EXPRESSION} WHERE id = ?`,
            [content, type, parentId, sortRank, blockId],
          );
          await reconcileNoteBlockEdges(blockId, JSON.parse(content), tx);
        } else {
          await tx.execute(`DELETE FROM edges WHERE source_block_id = ?`, [write.blockId]);
          await deleteEntityAttachments(write.blockId, tx);
          await tx.execute(`DELETE FROM blocks WHERE id = ?`, [write.blockId]);
        }
      }
    });
    // Reached only if the transaction committed — a throw above leaves the
    // snapshot untouched so the next flush retries the same writes.
    this.snapshot = next;
    await this.onPersisted?.();
  }

  /**
   * Reconcile the open document with a remote row set. Local-dirty precedence:
   * while there is unsaved local work, defer (local wins); otherwise rebuild the
   * doc from the rows without adding to the undo history.
   */
  reconcileRemote(editor: Editor, rows: BlockDocumentRow[]) {
    // An empty note's stamped first line is never saved, and is no work to keep:
    // deferring to it would leave the note empty when its rows arrive.
    const isUntouched = this.timer === null && this.snapshot.size === 0 && isEmptyDoc(decomposeDoc(this.getDoc()));
    if (this.hasPendingWrites() && !isUntouched) return;

    const { state, view } = editor;
    // Normalize the incoming rows THROUGH the schema so the comparison is
    // apples-to-apples with the editor's own JSON — otherwise an unchanged row
    // set looks different and triggers a needless full-document replace.
    const newDoc = state.schema.nodeFromJSON(assembleDoc(rows));
    const normalized = newDoc.toJSON();
    if (JSON.stringify(normalized) === JSON.stringify(editor.getJSON())) {
      this.snapshot = this.buildSnapshotFromDoc(normalized, rows);
      return;
    }

    const selectionFrom = state.selection.from;
    const tr = state.tr.replaceWith(0, state.doc.content.size, newDoc.content);
    tr.setMeta("addToHistory", false);
    const mappedPos = Math.min(selectionFrom, tr.doc.content.size);
    try {
      tr.setSelection(Selection.near(tr.doc.resolve(mappedPos)));
    } catch {
      // Selection restore is best-effort.
    }
    view.dispatch(tr);
    this.snapshot = this.buildSnapshotFromDoc(normalized, rows);
  }

  dispose() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    activePersisters.delete(this);
  }
}
