/// <reference types="vitest/globals" />

/** Locking a note: what is left of its words on the device, and what a failure leaves. */

vi.mock("@/lib/powersync/db", async () => (await import("./locked.helpers")).dbModule);
vi.mock("@/lib/storage/local-blob-store", async () => (await import("./locked.helpers")).blobStoreModule);
vi.mock("@/lib/shared/auth", async () => (await import("./locked.helpers")).authModule);
vi.mock("@/lib/shared/logger", async () => (await import("./locked.helpers")).loggerModule);
vi.mock("@/lib/powersync/server-tables", async () => (await import("./locked.helpers")).serverTablesModule);
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

import { newKey } from "@/lib/encryption/crypto";
import { createKey, unlockKeys, WrongPasswordError } from "@/lib/encryption/keys";
import { assembleDoc, type BlockDocumentRow } from "@/lib/notes/editor/block-document";
import { BlockDocumentPersister } from "@/lib/notes/editor/block-persister";
import type { NoteKey } from "@/lib/notes/locked/files";
import { lockNote, LockProblem } from "@/lib/notes/locked/lock";
import { LockedNote, LockedNoteError } from "@/lib/notes/locked/open-note";
import { deleteNotePage, updateNotePageProperties, updateNotePageTitle } from "@/lib/notes/notes";
import { ensureSearchIndex, forgetNoteText, primeSearchIndexLocal } from "@/lib/search/search-index";
import { resolveUrl } from "@/lib/storage/attachment-sync";
import { blobPreview } from "@/lib/storage/blob-preview";

import { aBlock, addBlock, addFile, addPage, allBytes, count, device, doc, elsewhere, everything, files, itemIds, outline, PAGE, picture, properties, rank, useNewDevice, words } from "./locked.helpers";

const OTHER_PAGE = "22222222-2222-4222-8222-222222222222";
const TARGET = "33333333-3333-4333-8333-333333333333";
const BANNER = "44444444-4444-4444-8444-444444444444";
const INLINE = "55555555-5555-4555-8555-555555555555";
const LISTED = "66666666-6666-4666-8666-666666666666";
const CHEAP = { memory: 64, iterations: 1, parallelism: 1 };

const MARKERS = {
  body: "zorblequat", checkbox: "vimplenork", summary: "quaxifrond", custom: "drubnozzle", bannerName: "wexlimuck", linkTarget: TARGET,
  linkLabel: "plindertock", imageBytes: "jorvikspan", imageName: "glimphorst", deletedBlock: "skrindleby", refused: "yompleduff", listedName: "crundlepit",
  deletedFile: "fnordwick", refusedProperty: "blenkisoppo", deletedEdit: "trozzlebeam", oldSummary: "hubbermorn", nested: "wumplefritz",
};
const found = (text: string) => Object.entries(MARKERS).filter(([, marker]) => text.toLowerCase().includes(marker)).map(([name]) => name);

let key: NoteKey;
beforeEach(async () => {
  useNewDevice();
  key = { id: "k1", key: await newKey() };
});
const keys = () => new Map([[key.id, key.key]]);
const db = () => device.db;
const queue = () => db().all<{ data: string }>("SELECT data FROM ps_crud ORDER BY id").map((row) => JSON.parse(row.data) as { op: string; type: string; id: string; data?: Record<string, string> });
const uploaded = () => db().all("DELETE FROM ps_crud");

/** A note with one made-up word in every place that can hold one. */
function writeNote() {
  addPage(db(), { emoji: "🌴", favorite: true, summary: MARKERS.summary, banner: BANNER, custom: { p1: MARKERS.custom } }, { folder_id: "folder-1" });
  addPage(db(), {}, { id: OTHER_PAGE, title: "Another" });
  addBlock(db(), aBlock("other", words("Untouched"), 0), OTHER_PAGE);
  db().insert("entity_tags", { id: "et", user_id: "u", entity_id: PAGE, entity_kind: "note", tag_id: "t1" });
  addBlock(db(), aBlock("b1", words(MARKERS.body), 0));
  addBlock(db(), aBlock("b2", doc({ type: "taskLine", attrs: { checked: true }, content: [{ type: "text", text: MARKERS.checkbox }] }), 1, null, "task"));
  addBlock(db(), aBlock("b3", doc({ type: "paragraph", content: [{ type: "entityRef", attrs: { kind: "note", id: TARGET, label: MARKERS.linkLabel } }] }), 2));
  addBlock(db(), aBlock("b4", picture(INLINE), 3));
  addBlock(db(), aBlock("b5", words(MARKERS.nested), 0, "b1"));
  db().insert("edges", { id: "e1", source_block_id: "b3", target_id: TARGET, user_id: "u", type: "ref" });
  addFile(db(), BANNER, { page_id: PAGE }, `${MARKERS.bannerName}.png`, "banner bytes");
  addFile(db(), INLINE, { block_id: "b4" }, `${MARKERS.imageName}.png`, MARKERS.imageBytes);
  addFile(db(), LISTED, { page_id: PAGE }, `${MARKERS.listedName}.pdf`, "paper", "application/pdf");
}

/** Edits and deletes from before, that only the queue and the refused uploads still know of. */
function addHistory() {
  addBlock(db(), aBlock("gone", words(MARKERS.deletedBlock), 4));
  addFile(db(), "gone-file", { block_id: "gone" }, `${MARKERS.deletedFile}.png`, "x");
  db().insert("edges", { id: "gone-edge", source_block_id: "gone", target_id: TARGET, user_id: "u", type: "ref" });
  db().all("UPDATE blocks SET content = ? WHERE id = 'gone'", [words(MARKERS.deletedEdit)]);
  for (const table of ["edges", "attachments", "blocks"]) db().all(`DELETE FROM ${table} WHERE id LIKE 'gone%'`);
  files.delete("gone-file");
  const now = JSON.stringify(properties(db()));
  db().all("UPDATE pages SET properties = ? WHERE id = ?", [JSON.stringify({ summary: MARKERS.oldSummary, emoji: "🌴" }), PAGE]);
  db().all("UPDATE pages SET properties = ? WHERE id = ?", [now, PAGE]);
  const refuse = (id: string, table: string, row: string, data: unknown) => db().insert("rejected_uploads", { id, table_name: table, row_id: row, kind: "patch", data: JSON.stringify(data), reason: "no" });
  refuse("r1", "blocks", "b1", { id: "b1", content: JSON.parse(words(MARKERS.refused)) });
  refuse("r2", "blocks", "never", { id: "never", page_id: PAGE, content: JSON.parse(words(MARKERS.refused)) });
  refuse("r3", "pages", PAGE, { id: PAGE, title: "Kept", properties: { summary: MARKERS.refusedProperty, emoji: "🌴" } });
  refuse("r4", "blocks", "other", { id: "other", content: JSON.parse(words("Someone else's")) });
}

describe("lockNote", () => {
  it("leaves no private word anywhere on the device", async () => {
    await ensureSearchIndex();
    await primeSearchIndexLocal();
    writeNote();
    addHistory();
    await primeSearchIndexLocal();
    // The test itself has to see all of them first, or it proves nothing.
    expect(found(everything(db()) + (await allBytes())).sort()).toEqual(Object.keys(MARKERS).sort());
    expect(db().all("SELECT * FROM search_index WHERE search_index MATCH ?", [MARKERS.body])).toHaveLength(1);

    updateNotePageTitle(PAGE, "Holiday in May");
    updateNotePageProperties(PAGE, { summary: `${MARKERS.summary} again` });
    expect(await lockNote(PAGE, key)).toBe(true);
    await vi.waitFor(() => expect(files.has(INLINE)).toBe(false));

    expect(found(everything(db()))).toEqual([]);
    expect(found(await allBytes())).toEqual([]);
    for (const { id } of db().all<{ id: string }>("SELECT id FROM attachments")) expect(blobPreview(id)).toBeNull();

    // What stays readable.
    expect(db().all("SELECT title, folder_id FROM pages WHERE id = ?", [PAGE])).toEqual([{ title: "Holiday in May", folder_id: "folder-1" }]);
    expect(properties(db())).toEqual({ emoji: "🌴", favorite: true, encrypted: true });
    expect(count(db(), "entity_tags")).toBe(1);
    expect(db().all("SELECT title, body FROM search_index WHERE entity_id = ?", [PAGE])).toEqual([{ title: "Holiday in May", body: "" }]);
    expect(db().all("SELECT id FROM blocks")).toEqual([{ id: "other" }]);

    const note = await LockedNote.open(PAGE, keys());
    expect(note.getContent().properties.summary).toBe(`${MARKERS.summary} again`);
    note.close();
  });

  it("leaves other notes' waiting and refused changes alone", async () => {
    writeNote();
    addHistory();
    await lockNote(PAGE, key);
    expect(queue().filter((entry) => entry.type === "blocks" && entry.op === "PUT").map((entry) => entry.id)).toEqual(["other"]);
    expect(db().all("SELECT id FROM rejected_uploads ORDER BY id")).toEqual([{ id: "r3" }, { id: "r4" }]);
    expect(JSON.parse(db().all<{ data: string }>("SELECT data FROM rejected_uploads WHERE id = 'r3'")[0].data)).toEqual({ id: PAGE, title: "Kept", properties: { emoji: "🌴" } });
  });

  it("keeps the deletes that wait, and adds its own", async () => {
    writeNote();
    addHistory();
    await lockNote(PAGE, key);
    const deletes = queue().filter((entry) => entry.op === "DELETE").map((entry) => entry.id);
    expect(deletes).toEqual(expect.arrayContaining(["gone", "gone-file", "gone-edge", "b1", "b2", "b3", "b4", "b5", "e1", BANNER, INLINE, LISTED]));
  });

  it("still uploads a page the server never had, with its readable properties only", async () => {
    writeNote();
    await lockNote(PAGE, key);
    const put = queue().find((entry) => entry.op === "PUT" && entry.type === "pages" && entry.id === PAGE)!;
    expect(put.data).toMatchObject({ title: "Holiday", folder_id: "folder-1" });
    expect(JSON.parse(put.data!.properties)).toEqual({ emoji: "🌴", favorite: true });
    // The encrypted text goes up before the plain text is deleted.
    const at = (test: (entry: ReturnType<typeof queue>[number]) => boolean) => queue().findIndex(test);
    expect(at((entry) => entry.type === "encrypted_items" && entry.op === "PUT")).toBeLessThan(at((entry) => entry.type === "blocks" && entry.op === "DELETE"));
  });

  it("gives everything back when opened, files by their real names", async () => {
    writeNote();
    await lockNote(PAGE, key);
    const note = await LockedNote.open(PAGE, keys());
    const { blocks, properties: hidden } = note.getContent();
    expect(blocks.map(({ id, parent_block_id }) => [id, parent_block_id])).toEqual(expect.arrayContaining([["b1", null], ["b5", "b1"], ["b4", null]]));
    expect(outline(blocks)).toEqual([MARKERS.body, `  ${MARKERS.nested}`, MARKERS.checkbox, "", ""]);
    expect(hidden).toMatchObject({ summary: MARKERS.summary, custom: { p1: MARKERS.custom } });
    expect(blocks.find((block) => block.id === "b2")!.content).toContain('"checked":true');

    const rows = db().all<Parameters<typeof note.describeFiles>[0][number]>("SELECT * FROM attachments");
    expect(rows.map((row) => [row.file_name, row.mime_type, row.block_id])).toEqual(Array(3).fill(["Locked file", "application/octet-stream", null]));
    const named = note.describeFiles(rows);
    expect(named.map((row) => row.file_name).sort()).toEqual([`${MARKERS.listedName}.pdf`, `${MARKERS.imageName}.png`, `${MARKERS.bannerName}.png`].sort());
    const image = named.find((row) => row.file_name === `${MARKERS.imageName}.png`)!;
    expect([image.mime_type, image.block_id]).toEqual(["image/png", PAGE]);
    expect(blocks.find((block) => block.id === "b4")!.content).toContain(image.id);
    expect(hidden.banner).toBe(named.find((row) => row.file_name === `${MARKERS.bannerName}.png`)!.id);

    const url = (await resolveUrl(image as { id: string; file_path: string }))!;
    expect(await (await fetch(url)).text()).toBe(MARKERS.imageBytes);
    note.close();
    // Closed, its bytes are only bytes.
    const shut = (await resolveUrl(image as { id: string; file_path: string }))!;
    expect(await (await fetch(shut)).text()).not.toContain(MARKERS.imageBytes);
  });

  it("opens with the right password only", async () => {
    writeNote();
    const made = await createKey("notes", "plum-otter-9", undefined, CHEAP);
    await lockNote(PAGE, made);
    await expect(unlockKeys("notes", "plum-otter-8")).rejects.toThrow(WrongPasswordError);
    const note = await LockedNote.open(PAGE, await unlockKeys("notes", "plum-otter-9"));
    expect(outline(note.getContent().blocks)[0]).toBe(MARKERS.body);
    note.close();
    await expect(LockedNote.open(PAGE, new Map([["k9", await newKey()]]))).rejects.toMatchObject({ problem: "other-password" });
    await expect(LockedNote.open(PAGE, new Map([[made.id, await newKey()]]))).rejects.toMatchObject({ problem: "damaged" });
  });

  it("doesn't open changed or moved data, or a page with none", async () => {
    writeNote();
    await expect(LockedNote.open(PAGE, keys())).rejects.toMatchObject({ problem: "missing" });
    await lockNote(PAGE, key);
    db().all("UPDATE encrypted_items SET item_id = ?", [OTHER_PAGE]);
    await expect(LockedNote.open(OTHER_PAGE, keys())).rejects.toBeInstanceOf(LockedNoteError);
    db().all("UPDATE encrypted_items SET item_id = ?, version = 99", [PAGE]);
    await expect(LockedNote.open(PAGE, keys())).rejects.toMatchObject({ problem: "newer" });
  });

  it("refuses a note that is locked already", async () => {
    writeNote();
    await lockNote(PAGE, key);
    await expect(lockNote(PAGE, key)).rejects.toThrow(LockProblem);
    expect(itemIds(db())).toHaveLength(1);
  });
});

describe("a lock that fails", () => {
  const editor = (initial: BlockDocumentRow[]) => {
    let rows = initial;
    const persister = new BlockDocumentPersister(PAGE, { getDoc: () => assembleDoc(rows), debounceMs: 5 });
    persister.hydrate(initial);
    return { persister, type: (text: string) => (rows = rows.map((row, i) => (i === 0 ? { ...row, content: words(text) } : row))) };
  };
  const plainRows = () => db().all<BlockDocumentRow>("SELECT id, parent_block_id, type, content, sort_rank FROM blocks WHERE page_id = ? ORDER BY sort_rank, id", [PAGE]);

  /** The note as it was, and only its own files. */
  async function expectUntouched(run: () => Promise<unknown>, message: string | RegExp) {
    const state = () => ["pages", "blocks", "edges", "attachments", "encrypted_items", "rejected_uploads", "ps_crud"].map((table) => db().all(`SELECT * FROM ${table}`));
    const [before, bytes] = [state(), [...files.keys()]];
    await expect(run()).rejects.toThrow(message);
    expect(state()).toEqual(before);
    expect([...files.keys()]).toEqual(bytes);
  }

  it("changes nothing when a file isn't here", async () => {
    writeNote();
    addHistory();
    elsewhere.add(LISTED);
    await expectUntouched(() => lockNote(PAGE, key), /isn't on this device yet/);
  });

  it("keeps no encrypted copy when a later file can't be stored", async () => {
    writeNote();
    db().all("UPDATE attachments SET mime_type = 'application/x-odd' WHERE id = ?", [LISTED]);
    await expectUntouched(() => lockNote(PAGE, key), /rejected/);
  });

  it("changes nothing when the transaction fails near its end", async () => {
    writeNote();
    addHistory();
    db().all("CREATE TRIGGER stop BEFORE DELETE ON blocks BEGIN SELECT RAISE(ABORT, 'disk full'); END");
    await expectUntouched(() => lockNote(PAGE, key), /disk full/);
  });

  it("notices a change that sync made meanwhile", async () => {
    writeNote();
    const run = db().writeTransaction;
    db().writeTransaction = async (work) => {
      db().all("UPDATE blocks SET content = ? WHERE id = 'b1'", [words("From the laptop")]);
      return run(work);
    };
    await expect(lockNote(PAGE, key)).rejects.toThrow(/changed while it was being locked/);
    expect(itemIds(db())).toEqual([]);
    expect(plainRows().find((row) => row.id === "b1")!.content).toBe(words("From the laptop"));
    expect([...files.keys()].sort()).toEqual([BANNER, INLINE, LISTED].sort());
  });

  it("lets the open editor save again, what was typed meanwhile too", async () => {
    addPage(db());
    addBlock(db(), aBlock("b1", words("one")));
    const { persister, type } = editor(plainRows());
    db().all("CREATE TRIGGER stop BEFORE DELETE ON blocks BEGIN SELECT RAISE(ABORT, 'disk full'); END");
    const run = db().writeTransaction;
    db().writeTransaction = (work) => {
      type("two");
      db().writeTransaction = run;
      return run(work);
    };
    await expect(lockNote(PAGE, key)).rejects.toThrow("disk full");
    await vi.waitFor(() => expect(plainRows()[0].content).toBe(words("two")));
    persister.dispose();
  });

  it("takes the editor's last words along, and never lets it write plain ones again", async () => {
    addPage(db());
    addBlock(db(), aBlock("b1", words("one")));
    const { persister, type } = editor(plainRows());
    type("two");
    // Typed while the editor's own save runs.
    const run = db().writeTransaction;
    let isFirst = true;
    db().writeTransaction = async (work) => {
      const result = await run(work);
      if (isFirst) type("three");
      isFirst = false;
      return result;
    };
    await lockNote(PAGE, key);
    type("four");
    persister.markChanged();
    await persister.flush();
    expect(count(db(), "blocks")).toBe(0);
    persister.dispose();
    const note = await LockedNote.open(PAGE, keys());
    expect(outline(note.getContent().blocks)).toEqual(["three"]);
    note.close();
  });

  it("isn't reported when only the clearing up fails", async () => {
    await ensureSearchIndex();
    await primeSearchIndexLocal();
    writeNote();
    db().all("DROP TABLE search_index");
    expect(await lockNote(PAGE, key)).toBe(false);
    expect(itemIds(db())).toHaveLength(1);
  });
});

it("forgets a note's words in the index at once, though it only marks deleted rows", async () => {
  await ensureSearchIndex();
  await primeSearchIndexLocal();
  addPage(db());
  addBlock(db(), aBlock("b1", words(MARKERS.body), 0));
  await primeSearchIndexLocal();
  db().all("DELETE FROM blocks");
  uploaded();
  expect(everything(db())).toContain(MARKERS.body);
  await forgetNoteText(PAGE);
  expect(everything(db())).not.toContain(MARKERS.body);
});

it("deletes the encrypted text with the note", async () => {
  writeNote();
  await lockNote(PAGE, key);
  db().insert("encrypted_items", { id: "second", item_type: "note", item_id: PAGE });
  db().insert("encrypted_items", { id: "another", item_type: "note", item_id: OTHER_PAGE });
  await deleteNotePage(PAGE);
  expect(db().all("SELECT id FROM encrypted_items")).toEqual([{ id: "another" }]);
  expect(count(db(), "attachments")).toBe(0);
});

it("leaves no text behind when a note is deleted for good while it is open", async () => {
  writeNote();
  await lockNote(PAGE, key);
  const note = await LockedNote.open(PAGE, keys());
  await deleteNotePage(PAGE);
  await note.saveBlocks([{ op: "insert", row: { blockId: "late", parentId: null, type: "text", content: words("late"), sortRank: rank(9) } }]);
  note.close();
  expect(itemIds(db())).toEqual([]);
});
