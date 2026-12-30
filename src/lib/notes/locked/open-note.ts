/**
 * One locked note while it is open: its text in memory, and the only way to save it.
 *
 * Every save encrypts the whole note into a new row and deletes the rows it was
 * read from. Another device's save made meanwhile stays, and is added to the text
 * the next time the rows are read, so neither device loses words.
 */

import { deleteItems, insertSealedItem, readItems, sealItem } from "@/lib/encryption/items";
import type { NoteAttachmentRow } from "@/hooks/use-notes";
import type { BlockWrite, PersistedBlock } from "@/lib/notes/editor/block-diff";
import { serializeNoteDocument } from "@/lib/notes/notes-content";
import { db } from "@/lib/powersync/db";
import { flushUpdate, SQL_UTC_NOW_EXPRESSION } from "@/lib/shared/debounced-update";
import { forgetNoteText } from "@/lib/search/search-index";
import { logger as log } from "@/lib/shared/logger";
import type { JsonValue } from "@/lib/shared/types";
import { discardStoredBytes, insertAttachmentRow, purgeFiles, SEALED_FILE_MIME, type AttachOptions, type StoredBytes } from "@/lib/storage/attachments";
import { dropBlobPreview } from "@/lib/storage/blob-preview";
import { addFileOpener, removeFileOpener } from "@/lib/storage/file-openers";

import { addOtherText, NOTE_ITEM, parsePageProperties, reapplyEdits, renameFiles, saysTheSame, splitProperties, unusedFiles, type LockedBlock, type LockedContent, type LockedFile } from "./content";
import { openSealedFile, sealPlainFiles, storeSealedFile, type NoteKey, type PlainFile } from "./files";

/** How long an edit outside the text, such as the summary, waits. Each save encrypts and uploads the whole note. */
const SAVE_DELAY_MS = 3_000;

/** Why a note can't be shown. */
export type OpenProblem = "missing" | "other-password" | "damaged" | "newer";

export class LockedNoteError extends Error {
  constructor(readonly problem: OpenProblem) {
    super(problem);
  }
}

type FileRow = PlainFile;
type Database = typeof db;

/** Plain text on its way into the note. */
interface PlainText {
  content: LockedContent;
  properties: Record<string, JsonValue>;
  blocks: LockedBlock[];
  files: { from: FileRow; stored: StoredBytes }[];
}

const EMPTY: LockedContent = { blocks: [], properties: {}, files: [] };
const list = (ids: readonly unknown[]) => ids.map(() => "?").join(", ");
const headingOf = (createdAt: string) => `Also saved on another device, ${createdAt.slice(0, 16).replace("T", " ")} UTC`;

/** The notes open now, for saving on the way out. */
const openNotes = new Set<LockedNote>();

export const hasUnsavedLockedNotes = () => [...openNotes].some((note) => note.isDirty);

export function flushLockedNotes(): Promise<void> {
  return Promise.all([...openNotes].map((note) => note.flush())).then(() => undefined);
}

export class LockedNote {
  /** A part of the note that couldn't be read. The rest is shown, and that part is left alone. */
  partProblem: Exclude<OpenProblem, "missing"> | null = null;
  isDirty = false;

  private content = EMPTY;
  /** The text without the edits that aren't saved yet. */
  private saved = EMPTY;
  /** Taken in, but still in the plain tables until a save succeeds. */
  private plain: PlainText | null = null;
  /** The newest row, for naming what another device wrote. */
  private newest = { id: "", keyId: "", heading: "" };
  /** Blocks that another device changed, which the editor may not have seen before it saves its own version. */
  private changedElsewhere = new Set<string>();
  private isEditorBehind = false;
  /** The rows this text came from, which the next save replaces. */
  private basedOn: string[] = [];
  private seen = new Set<string>();
  /** Stored, but not yet in the text or among the rows. */
  private arriving = new Set<string>();
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private closed = false;

  private constructor(
    readonly pageId: string,
    private readonly keys: ReadonlyMap<string, CryptoKey>,
    private readonly database: Database,
  ) {}

  /** Throws `LockedNoteError` when there is nothing it can show. */
  static async open(pageId: string, keys: ReadonlyMap<string, CryptoKey>, database: Database = db): Promise<LockedNote> {
    const note = new LockedNote(pageId, keys, database);
    await note.run(() => note.read());
    openNotes.add(note);
    return note;
  }

  readonly getContent = (): LockedContent => this.content;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** The key new text and files are encrypted with: the note's own, or two passwords would swap places. */
  private key(): NoteKey {
    const own = this.keys.get(this.newest.keyId);
    if (own) return { id: this.newest.keyId, key: own };
    const [id, key] = this.keys.entries().next().value!;
    return { id, key };
  }

  /** One thing at a time: a read between a save's rows and its bookkeeping would take them for another device's. */
  private run<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => {});
    return next;
  }

  private show(content: LockedContent) {
    const kept = new Set(content.files.map((file) => file.id));
    for (const { id } of this.content.files) if (!kept.has(id)) removeFileOpener(id);
    this.content = content;
    if (!this.closed) for (const file of content.files) addFileOpener(file.id, (stored) => openSealedFile(file, this.keys, stored));
    this.listeners.forEach((listener) => listener());
  }

  // ─── Reading ───────────────────────────────────────────────────────────────

  private async read(): Promise<void> {
    // Text that is half moved in has to be saved before anything is read over it.
    if (this.plain) await this.write();
    const rows = await readItems<LockedContent>(this.keys, NOTE_ITEM, this.pageId, this.database);
    if (rows.length === 0) throw new LockedNoteError("missing");
    const readable = rows.flatMap((row) => (row.problem === null && row.value ? [{ ...row, value: row.value }] : []));
    const problem = rows.find((row) => row.problem)?.problem ?? null;
    this.partProblem = problem === "no-key" ? "other-password" : problem;
    const newest = readable.at(-1);
    if (!newest) throw new LockedNoteError(this.partProblem ?? "damaged");

    let content = newest.value;
    for (const row of readable.slice(0, -1).reverse()) {
      content = addOtherText(content, { ...row.value, id: row.id, heading: headingOf(row.createdAt) });
    }
    const isMerged = !saysTheSame(newest.value, content);
    const saved = content;
    this.newest = { id: newest.id, keyId: newest.keyId, heading: headingOf(newest.createdAt) };
    content = reapplyEdits(content, this.content, this.saved, this.newest);
    const files = this.content.files.filter((file) => this.arriving.has(file.id) && !content.files.some((known) => known.id === file.id));
    if (files.length > 0) content = { ...content, files: [...content.files, ...files] };

    const plain = await this.takePlainText(content);
    // An edit can have come in while the files were read.
    if (plain) this.isDirty = true;
    this.plain = plain;
    this.saved = saved;
    if (this.basedOn.length > 0) this.noteChanges(plain?.content ?? content);
    this.basedOn = readable.map((row) => row.id);
    this.seen = new Set(rows.map((row) => row.id));
    this.show(plain?.content ?? content);
    try {
      if (isMerged || plain) await this.write();
      else if (readable.length > 1 && !this.isDirty) await this.dropOlder(newest.id);
    } catch (error) {
      // The text can still be shown. The next save tries again.
      log.warn("A locked note's texts couldn't be saved as one", error);
    }
  }

  /**
   * The newest row says all the others do. Writing one more would have two devices
   * that are both open answer each other's for ever.
   */
  private async dropOlder(newestId: string): Promise<void> {
    const older = this.basedOn.filter((id) => id !== newestId);
    await this.database.execute(`DELETE FROM encrypted_items WHERE id IN (${list(older)})`, older);
    this.basedOn = [newestId];
  }

  /** Remembers which blocks the editor would overwrite without having seen them. */
  private noteChanges(next: LockedContent) {
    if (next.blocks === this.content.blocks) return;
    const before = new Map(this.content.blocks.map((block) => [block.id, block.content]));
    for (const { id, content } of next.blocks) if (before.has(id) && before.get(id) !== content) this.changedElsewhere.add(id);
    this.isEditorBehind = true;
  }

  /**
   * Text that lies unencrypted on this page: written by a device that didn't know it
   * was locked, or by an older Dash. It moves into the note.
   */
  private async takePlainText(content: LockedContent): Promise<PlainText | null> {
    const blocks = await this.database.getAll<LockedBlock>("SELECT id, parent_block_id, type, content, sort_rank FROM blocks WHERE page_id = ? ORDER BY sort_rank", [this.pageId]);
    const page = await this.database.getOptional<{ properties: string | null }>("SELECT properties FROM pages WHERE id = ?", [this.pageId]);
    const { visible, hidden } = splitProperties(parsePageProperties(page?.properties));
    const files = await this.database.getAll<FileRow>(
      "SELECT id, file_path, file_name, mime_type, block_id FROM attachments WHERE (page_id = ? OR block_id IN (SELECT id FROM blocks WHERE page_id = ?)) AND mime_type IS NOT ?",
      [this.pageId, this.pageId, SEALED_FILE_MIME],
    );
    const sealed = (await sealPlainFiles(this.pageId, files, this.key())).flatMap((file) => file ?? []);
    // A file whose bytes aren't here yet keeps its block, or the picture would be lost.
    const movable = blocks.filter(({ id }) => !files.some((file) => file.block_id === id && !sealed.some(({ from }) => from.id === file.id)));
    const added = addOtherText(content, { id: this.pageId, heading: "Written while this note was locked", blocks, properties: hidden, files: sealed.map(({ file }) => file) });
    // Such a block stays behind without being anything new.
    if (movable.length === 0 && Object.keys(hidden).length === 0 && sealed.length === 0 && visible.encrypted === true && saysTheSame(content, added)) return null;

    // The whole note: a block that came in before its file did names it too.
    const renamed = renameFiles(added, new Map(sealed.map(({ from, file }) => [from.id, file.id])));
    return { content: { ...renamed, files: added.files }, properties: hidden, blocks: movable, files: sealed };
  }

  /** Another device, or another tab, changed the note's rows. */
  sync(ids: readonly string[]): void {
    void this.run(async () => {
      if (this.closed || ids.length === 0 || ids.every((id) => this.seen.has(id))) return;
      await this.read();
    }).catch((error) => log.warn("A locked note couldn't be read again", error));
  }

  // ─── Changing ──────────────────────────────────────────────────────────────

  /** The editor's changes. Only those: text that came from another device meanwhile is not the editor's to delete. */
  readonly saveBlocks = async (writes: BlockWrite[], before?: ReadonlyMap<string, PersistedBlock>): Promise<void> => {
    const blocks = new Map(this.content.blocks.map((block) => [block.id, block]));
    const lost: LockedBlock[] = [];
    for (const write of writes) {
      const id = write.op === "delete" ? write.blockId : write.row.blockId;
      const theirs = blocks.get(id);
      const basis = before?.get(id)?.content;
      // The editor wrote over another device's words without having shown them.
      if (this.changedElsewhere.delete(id) && theirs && (basis === undefined || serializeNoteDocument(basis) !== serializeNoteDocument(theirs.content))) lost.push(theirs);
      if (write.op === "delete") {
        blocks.delete(write.blockId);
        continue;
      }
      const { blockId, parentId, type, content, sortRank } = write.row;
      blocks.set(blockId, { id: blockId, parent_block_id: parentId, type, content, sort_rank: sortRank });
    }
    this.isDirty = true;
    const content = { ...this.content, blocks: [...blocks.values()] };
    this.show(lost.length > 0 ? addOtherText(content, { ...this.newest, blocks: lost, properties: {}, files: [] }) : content);
    if (lost.length > 0) this.isEditorBehind = true;
    await this.flush();
    if (!this.isEditorBehind) return;
    this.isEditorBehind = false;
    // The editor takes in nothing while it has something to save, so it is told again after.
    setTimeout(() => {
      if (!this.closed) this.show({ ...this.content, blocks: [...this.content.blocks] });
    }, 0);
  };

  readonly setProperties = (changes: Record<string, JsonValue | undefined>): void => {
    const properties = { ...this.content.properties };
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined) delete properties[key];
      else properties[key] = value;
    }
    this.change({ ...this.content, properties });
  };

  readonly setCustomValue = (definitionId: string, value: JsonValue | undefined): void => {
    const custom = { ...parsePageProperties(this.content.properties.custom) };
    if (value === undefined) delete custom[definitionId];
    else custom[definitionId] = value;
    this.setProperties({ custom });
  };

  private change(content: LockedContent) {
    // An Undo pressed after the note shut would save its old text beside the new.
    if (this.closed) return;
    this.isDirty = true;
    this.show(content);
    this.saveSoon();
  }

  private saveSoon() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush().catch(() => {}), SAVE_DELAY_MS);
  }

  // ─── Files ─────────────────────────────────────────────────────────────────

  /** Encrypts a file and keeps it. `recordFile` makes it part of the note. */
  readonly storeFile = async (file: Blob, opts: AttachOptions, inline: boolean): Promise<StoredBytes> => {
    const sealed = await storeSealedFile(this.pageId, file, opts, this.key(), inline);
    this.arriving.add(sealed.file.id);
    this.show({ ...this.content, files: [...this.content.files, sealed.file] });
    return sealed.stored;
  };

  readonly recordFile = async (stored: StoredBytes): Promise<void> => {
    await insertAttachmentRow(stored, this.database);
    this.arriving.delete(stored.id);
    this.isDirty = true;
    await this.flush();
  };

  readonly discardFile = async (stored: StoredBytes): Promise<void> => {
    this.arriving.delete(stored.id);
    this.show({ ...this.content, files: this.content.files.filter((file) => file.id !== stored.id) });
    await discardStoredBytes(stored);
  };

  readonly deleteFile = async (id: string): Promise<void> => {
    const rows = await this.database.getAll<{ id: string; file_path: string | null }>("SELECT id, file_path FROM attachments WHERE id = ?", [id]);
    await this.database.execute("DELETE FROM attachments WHERE id = ?", [id]);
    this.isDirty = true;
    this.show({ ...this.content, files: this.content.files.filter((file) => file.id !== id) });
    void purgeFiles(rows);
    await this.flush();
  };

  /** The note's file rows with their real names, which only the encrypted text holds. */
  describeFiles<T extends NoteAttachmentRow>(rows: readonly T[]): T[] {
    const known = new Map(this.content.files.map((file) => [file.id, file]));
    return rows.map((row) => {
      const file = known.get(row.id);
      // A file in the text is marked by a block id; which one is of no use to a list.
      return file ? { ...row, file_name: file.name, mime_type: file.mimeType, block_id: file.inline ? this.pageId : null } : row;
    });
  }

  // ─── Saving ────────────────────────────────────────────────────────────────

  readonly flush = (): Promise<void> =>
    this.run(async () => {
      if (this.isDirty) await this.write();
    });

  private async write(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const { plain } = this;
    const unused = new Set(unusedFiles(this.content).filter((file) => !this.arriving.has(file.id)).map((file) => file.id));
    // Dropped from what is shown only once their rows are gone, or a failed save would leave those behind.
    const withoutUnused = (content: LockedContent) => (unused.size > 0 ? { ...content, files: content.files.filter((file) => !unused.has(file.id)) } : content);
    const content = withoutUnused(this.content);

    this.isDirty = false;
    const { id: keyId, key } = this.key();
    try {
      const sealed = await sealItem(NOTE_ITEM, this.pageId, keyId, key, content);
      const gone = [...unused, ...(plain?.files.map(({ from }) => from.id) ?? [])];
      const purged = await this.database.writeTransaction(async (tx) => {
        // Deleted for good meanwhile: a row now would be left behind for ever.
        if ((await tx.getAll("SELECT id FROM pages WHERE id = ?", [this.pageId])).length === 0) {
          await deleteItems(NOTE_ITEM, this.pageId, tx);
          return [];
        }
        await insertSealedItem(sealed, this.basedOn, tx);
        const files = await tx.getAll<{ id: string; file_path: string | null }>(`SELECT id, file_path FROM attachments WHERE id IN (${list(gone)})`, gone);
        await tx.execute(`DELETE FROM attachments WHERE id IN (${list(gone)})`, gone);
        if (plain) {
          for (const block of plain.blocks) {
            // Sync can have changed it since it was read. Then it waits for the next time.
            if ((await tx.getAll("SELECT id FROM blocks WHERE id = ? AND content IS ?", [block.id, block.content])).length === 0) continue;
            await tx.execute("DELETE FROM edges WHERE source_block_id = ?", [block.id]);
            await tx.execute("DELETE FROM blocks WHERE id = ?", [block.id]);
          }
          const [page] = await tx.getAll<{ properties: string | null }>("SELECT properties FROM pages WHERE id = ?", [this.pageId]);
          const left = Object.entries(parsePageProperties(page?.properties)).filter(([key, value]) => JSON.stringify(plain.properties[key]) !== JSON.stringify(value));
          await tx.execute("UPDATE pages SET properties = ? WHERE id = ?", [JSON.stringify({ ...Object.fromEntries(left), encrypted: true }), this.pageId]);
          for (const { stored } of plain.files) await insertAttachmentRow(stored, tx);
        }
        await tx.execute(`UPDATE pages SET updated_at = ${SQL_UTC_NOW_EXPRESSION} WHERE id = ?`, [this.pageId]);
        return files;
      });
      this.basedOn = [sealed.id];
      this.seen.add(sealed.id);
      this.newest = { id: sealed.id, keyId, heading: headingOf(new Date().toISOString()) };
      this.saved = content;
      this.plain = null;
      if (unused.size > 0) this.show(withoutUnused(this.content));
      void purgeFiles(purged);
      if (plain) void forgetNoteText(this.pageId).catch((error) => log.warn("Couldn't take a locked note's words out of the search index", error));
    } catch (error) {
      this.isDirty = true;
      if (!this.closed) this.saveSoon();
      throw error;
    }
  }

  /** The text, saved and then held still, for taking the lock off. */
  async takeAll(): Promise<{ content: LockedContent; keys: ReadonlyMap<string, CryptoKey>; rowIds: readonly string[] }> {
    await flushUpdate(this.pageId, "pages");
    await this.flush();
    return { content: this.content, keys: this.keys, rowIds: this.basedOn };
  }

  /** Forgets the text. Save first: this doesn't. */
  close(): void {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    openNotes.delete(this);
    for (const file of this.content.files) {
      removeFileOpener(file.id);
      dropBlobPreview(file.id);
    }
  }
}

export type { LockedFile };
