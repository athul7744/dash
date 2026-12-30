/// <reference types="vitest/globals" />

/** Taking a lock off: the note is as it was, or nothing changes. */

vi.mock("@/lib/powersync/db", async () => (await import("./locked.helpers")).dbModule);
vi.mock("@/lib/storage/local-blob-store", async () => (await import("./locked.helpers")).blobStoreModule);
vi.mock("@/lib/shared/auth", async () => (await import("./locked.helpers")).authModule);
vi.mock("@/lib/shared/logger", async () => (await import("./locked.helpers")).loggerModule);
vi.mock("@/lib/powersync/server-tables", async () => (await import("./locked.helpers")).serverTablesModule);
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

import { newKey } from "@/lib/encryption/crypto";
import { insertSealedItem, sealItem } from "@/lib/encryption/items";
import { NOTE_ITEM } from "@/lib/notes/locked/content";
import type { NoteKey } from "@/lib/notes/locked/files";
import { lockNote, LockProblem, removeLock } from "@/lib/notes/locked/lock";
import { LockedNote } from "@/lib/notes/locked/open-note";

import { aBlock, addBlock, addFile, addPage, count, device, doc, elsewhere, everything, files, itemIds, outline, PAGE, picture, properties, rank, useNewDevice, words } from "./locked.helpers";

const TARGET = "33333333-3333-4333-8333-333333333333";
const BANNER = "44444444-4444-4444-8444-444444444444";
const INLINE = "55555555-5555-4555-8555-555555555555";

let key: NoteKey;
let note: LockedNote;
const db = () => device.db;
const link = doc({ type: "paragraph", content: [{ type: "text", text: "see " }, { type: "entityRef", attrs: { kind: "note", id: TARGET, label: "There" } }] });

beforeEach(async () => {
  useNewDevice();
  key = { id: "k1", key: await newKey() };
  addPage(db(), { emoji: "🌴", summary: "Short", banner: BANNER, custom: { p1: "x" } }, { folder_id: "f" });
  addBlock(db(), aBlock("b1", link, 0));
  addBlock(db(), aBlock("b2", words("inside"), 0, "b1"));
  addBlock(db(), aBlock("b3", picture(INLINE), 1));
  db().insert("edges", { id: "e1", source_block_id: "b1", target_id: TARGET, user_id: "u", type: "ref" });
  addFile(db(), BANNER, { page_id: PAGE }, "banner.png", "banner bytes");
  addFile(db(), INLINE, { block_id: "b3" }, "photo.png", "photo bytes");
  await lockNote(PAGE, key);
  note = await LockedNote.open(PAGE, new Map([[key.id, key.key]]));
});
afterEach(() => note.close());

const plainBlocks = () => db().all<{ id: string; parent_block_id: string | null; content: string; sort_rank: string; type: string }>("SELECT id, parent_block_id, type, content, sort_rank FROM blocks WHERE page_id = ? ORDER BY id", [PAGE]);

async function expectStillLocked(problem: RegExp) {
  const [rows, bytes] = [db().all("SELECT * FROM attachments"), [...files.keys()]];
  const failed = removeLock(note);
  await expect(failed).rejects.toThrow(LockProblem);
  await expect(failed).rejects.toThrow(problem);
  expect(properties(db()).encrypted).toBe(true);
  expect(count(db(), "blocks")).toBe(0);
  expect(itemIds(db()).length).toBeGreaterThan(0);
  expect(db().all("SELECT * FROM attachments")).toEqual(rows);
  expect([...files.keys()]).toEqual(bytes);
}

it("gives back the same blocks, properties, links and files", async () => {
  await removeLock(note);
  const files_ = db().all<{ id: string; page_id: string | null; block_id: string | null; file_name: string; mime_type: string }>("SELECT id, page_id, block_id, file_name, mime_type FROM attachments ORDER BY file_name");
  expect(files_.map(({ id: _, ...row }) => row)).toEqual([
    { page_id: PAGE, block_id: null, file_name: "banner.png", mime_type: "image/png" },
    { page_id: null, block_id: "b3", file_name: "photo.png", mime_type: "image/png" },
  ]);
  const [banner, photo] = files_;
  expect(await files.get(photo.id)!.text()).toBe("photo bytes");
  expect(plainBlocks()).toEqual([aBlock("b1", link, 0), aBlock("b2", words("inside"), 0, "b1"), aBlock("b3", picture(photo.id), 1)]);
  expect(properties(db())).toEqual({ emoji: "🌴", summary: "Short", banner: banner.id, custom: { p1: "x" } });
  expect(db().all("SELECT source_block_id, target_id, type FROM edges")).toEqual([{ source_block_id: "b1", target_id: TARGET, type: "ref" }]);
  expect(db().all("SELECT title, folder_id FROM pages WHERE id = ?", [PAGE])).toEqual([{ title: "Holiday", folder_id: "f" }]);
  expect(itemIds(db())).toEqual([]);
  await vi.waitFor(() => expect([...files.keys()].sort()).toEqual([banner.id, photo.id].sort()));
});

it("keeps a read-only note read-only, and a task's card a card, through a lock and back", async () => {
  await removeLock(note);
  const TASK = "22222222-2222-4222-8222-222222222222";
  const card = doc({ type: "paragraph", attrs: { embed: "task" }, content: [{ type: "entityRef", attrs: { kind: "task", id: TASK, label: "Buy rope" } }] });
  db().all("DELETE FROM blocks");
  db().all("DELETE FROM edges");
  addBlock(db(), aBlock("b9", card));
  db().all("UPDATE pages SET properties = ?", [JSON.stringify({ locked: true, summary: "Short" })]);
  await lockNote(PAGE, key);
  expect(properties(db())).toEqual({ locked: true, encrypted: true });
  expect(everything(db())).not.toContain("Buy rope");
  const again = await LockedNote.open(PAGE, new Map([[key.id, key.key]]));
  await removeLock(again);
  again.close();
  expect(properties(db())).toEqual({ locked: true, summary: "Short" });
  expect(plainBlocks()).toEqual([aBlock("b9", card)]);
  expect(db().all("SELECT target_id FROM edges")).toEqual([{ target_id: TASK }]);
});

it("includes edits that weren't saved yet, and can be locked again", async () => {
  note.setProperties({ summary: "Longer" });
  await removeLock(note);
  expect(properties(db()).summary).toBe("Longer");
  await lockNote(PAGE, key);
  const again = await LockedNote.open(PAGE, new Map([[key.id, key.key]]));
  expect(again.getContent().properties.summary).toBe("Longer");
  expect(outline(again.getContent().blocks)).toEqual(["see ", "  inside", ""]);
  again.close();
});

it("writes a parent before what is inside it", async () => {
  await note.saveBlocks([
    { op: "insert", row: { blockId: "new", parentId: null, type: "text", content: words("new"), sortRank: rank(5) } },
    { op: "update", row: { blockId: "b2", parentId: "new", type: "text", content: words("inside"), sortRank: rank(0) } },
  ]);
  db().all("DELETE FROM ps_crud");
  await removeLock(note);
  const puts = db().all<{ data: string }>("SELECT data FROM ps_crud ORDER BY id").map((row) => JSON.parse(row.data) as { op: string; type: string; id: string }).filter((entry) => entry.type === "blocks");
  expect(puts.findIndex((entry) => entry.id === "new")).toBeLessThan(puts.findIndex((entry) => entry.id === "b2"));
});

it("refuses while a part can't be read", async () => {
  const sealed = await sealItem(NOTE_ITEM, PAGE, key.id, key.key, { blocks: [], properties: {}, files: [] });
  await insertSealedItem({ ...sealed, data: "AAAA" }, [], db());
  note.close();
  note = await LockedNote.open(PAGE, new Map([[key.id, key.key]]));
  await expectStillLocked(/can't be opened/);
});

it("refuses when a file isn't on this device", async () => {
  elsewhere.add(note.getContent().files[1].id);
  await expectStillLocked(/isn't on this device yet/);
});

it("doesn't delete another device's text that came in meanwhile", async () => {
  const sealed = await sealItem(NOTE_ITEM, PAGE, key.id, key.key, { blocks: [aBlock("x", words("theirs"))], properties: {}, files: [] });
  await insertSealedItem(sealed, [], db());
  await expectStillLocked(/changed while its lock/);
  expect(itemIds(db())).toContain(sealed.id);
});

it("doesn't lose a property typed meanwhile", async () => {
  const run = db().writeTransaction;
  db().writeTransaction = (work) => {
    note.setProperties({ summary: "Typed late" });
    db().writeTransaction = run;
    return run(work);
  };
  await expectStillLocked(/changed while its lock/);
  await note.flush();
  expect(note.getContent().properties.summary).toBe("Typed late");
});

it("changes nothing when its transaction fails", async () => {
  db().all("CREATE TRIGGER stop BEFORE DELETE ON encrypted_items BEGIN SELECT RAISE(ABORT, 'disk full'); END");
  const bytes = [...files.keys()];
  await expect(removeLock(note)).rejects.toThrow("disk full");
  expect([count(db(), "blocks"), count(db(), "edges"), properties(db()).encrypted, [...files.keys()]]).toEqual([0, 0, true, bytes]);
});

it("works for a file whose row was never written, because Dash closed in between", async () => {
  const stored = await note.storeFile(new File(["late"], "late.png", { type: "image/png" }), {}, true);
  await note.saveBlocks([{ op: "insert", row: { blockId: "b9", parentId: null, type: "text", content: picture(stored.id), sortRank: rank(9) } }]);
  note.close();
  note = await LockedNote.open(PAGE, new Map([[key.id, key.key]]));
  await removeLock(note);
  expect(db().all("SELECT block_id FROM attachments WHERE file_name = 'late.png'")).toEqual([{ block_id: "b9" }]);
});
