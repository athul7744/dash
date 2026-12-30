/// <reference types="vitest/globals" />

/** An open locked note on one device: its saves, its files, and plain text that turns up on its page. */

vi.mock("@/lib/powersync/db", async () => (await import("./locked.helpers")).dbModule);
vi.mock("@/lib/storage/local-blob-store", async () => (await import("./locked.helpers")).blobStoreModule);
vi.mock("@/lib/shared/auth", async () => (await import("./locked.helpers")).authModule);
vi.mock("@/lib/shared/logger", async () => (await import("./locked.helpers")).loggerModule);
vi.mock("@/lib/powersync/server-tables", async () => (await import("./locked.helpers")).serverTablesModule);
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

import { newKey } from "@/lib/encryption/crypto";
import { insertSealedItem, sealItem } from "@/lib/encryption/items";
import type { BlockWrite } from "@/lib/notes/editor/block-diff";
import { NOTE_ITEM, type LockedContent } from "@/lib/notes/locked/content";
import type { NoteKey } from "@/lib/notes/locked/files";
import { flushLockedNotes, hasUnsavedLockedNotes, LockedNote } from "@/lib/notes/locked/open-note";
import { ensureSearchIndex, primeSearchIndexLocal } from "@/lib/search/search-index";
import { fileOpener } from "@/lib/storage/file-openers";

import { aBlock, addBlock, addFile, addPage, count, device, elsewhere, files, itemIds, outline, PAGE, picture, properties, rank, useNewDevice, words } from "./locked.helpers";

const FILE = "55555555-5555-4555-8555-555555555555";

let key: NoteKey;
let keys: Map<string, CryptoKey>;
let open: LockedNote[];
beforeEach(async () => {
  useNewDevice();
  key = { id: "k1", key: await newKey() };
  keys = new Map([[key.id, key.key]]);
  open = [];
});
afterEach(() => {
  open.forEach((note) => note.close());
  vi.useRealTimers();
});
const db = () => device.db;

async function addText(content: Partial<LockedContent>, by: NoteKey = key) {
  const sealed = await sealItem(NOTE_ITEM, PAGE, by.id, by.key, { blocks: [], properties: {}, files: [], ...content });
  await insertSealedItem(sealed, [], db());
  // Rows made within one millisecond have no order.
  await new Promise((resolve) => setTimeout(resolve, 3));
  return sealed.id;
}
async function openNote(with_ = keys) {
  const note = await LockedNote.open(PAGE, with_);
  open.push(note);
  return note;
}
const put = (id: string, content: string, at = 0, parentId: string | null = null, op: "insert" | "update" = "update"): BlockWrite => ({ op, row: { blockId: id, parentId, type: "text", content, sortRank: rank(at) } });
const linesOf = (note: LockedNote) => outline(note.getContent().blocks);
const reread = async () => {
  const note = await openNote();
  return linesOf(note);
};
const locked = (over: Record<string, unknown> = {}) => addPage(db(), { encrypted: true, ...over });
/** Waits for the reads that `sync` starts by itself. */
const settle = async (note: LockedNote) => {
  await new Promise((resolve) => setTimeout(resolve, 5));
  await note.flush();
};

describe("saving", () => {
  it("replaces the row it was read from", async () => {
    locked();
    const first = await addText({ blocks: [aBlock("b1", words("one"))] });
    const note = await openNote();
    await note.saveBlocks([put("b1", words("two")), put("b2", words("three"), 1, null, "insert")]);
    await note.saveBlocks([put("b1", words("four"))]);
    expect(itemIds(db())).toHaveLength(1);
    expect(itemIds(db())).not.toContain(first);
    expect(await reread()).toEqual(["four", "three"]);
    expect(count(db(), "blocks")).toBe(0);
  });

  it("saves the summary and properties after a while, or when asked", async () => {
    locked();
    await addText({ properties: { summary: "old", custom: { p1: "a", p2: "b" } } });
    const note = await openNote();
    note.setProperties({ summary: "new" });
    note.setCustomValue("p1", undefined);
    note.setCustomValue("p3", 7);
    expect([note.isDirty, hasUnsavedLockedNotes()]).toEqual([true, true]);
    await flushLockedNotes();
    expect([note.isDirty, hasUnsavedLockedNotes()]).toEqual([false, false]);
    expect((await openNote()).getContent().properties).toEqual({ summary: "new", custom: { p2: "b", p3: 7 } });
    expect(properties(db())).toEqual({ encrypted: true });
  });

  it("keeps edits that a failed save left, and tries again by itself", async () => {
    locked();
    const first = await addText({ blocks: [aBlock("b1", words("one"))] });
    const note = await openNote();
    db().all("CREATE TRIGGER stop BEFORE INSERT ON encrypted_items BEGIN SELECT RAISE(ABORT, 'disk full'); END");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await expect(note.saveBlocks([put("b1", words("two"))])).rejects.toThrow("disk full");
    expect(note.isDirty).toBe(true);
    expect(itemIds(db())).toEqual([first]);
    expect(linesOf(note)).toEqual(["two"]);
    db().all("DROP TRIGGER stop");
    await vi.advanceTimersByTimeAsync(3_000);
    await note.flush();
    vi.useRealTimers();
    expect(note.isDirty).toBe(false);
    expect(await reread()).toEqual(["two"]);
  });

  it("keeps an edit made while a save runs", async () => {
    locked();
    await addText({ blocks: [aBlock("b1", words("one"))] });
    const note = await openNote();
    const saving = note.saveBlocks([put("b1", words("two"))]);
    await Promise.resolve();
    await Promise.resolve();
    note.setProperties({ summary: "late" });
    await saving;
    await note.flush();
    expect((await openNote()).getContent().properties).toEqual({ summary: "late" });
  });

  it("goes on using the password the note was locked with", async () => {
    locked();
    const other = { id: "k2", key: await newKey() };
    await addText({ blocks: [aBlock("b1", words("one"))] }, other);
    const note = await openNote(new Map([...keys, [other.id, other.key]]));
    await note.saveBlocks([put("b1", words("two"))]);
    expect(db().all("SELECT key_id FROM encrypted_items")).toEqual([{ key_id: "k2" }]);
  });
});

describe("a part that can't be read", () => {
  it.each([
    ["damaged", { data: "AAAA" }, "damaged"],
    ["newer", { version: 9 }, "newer"],
    ["under another key", { key_id: "k9" }, "other-password"],
  ])("that is %s is told of, and never deleted", async (_, change, problem) => {
    locked();
    const bad = await addText({ blocks: [aBlock("x", words("unreadable"))] });
    for (const [column, value] of Object.entries(change)) db().all(`UPDATE encrypted_items SET ${column} = ? WHERE id = ?`, [value, bad]);
    await addText({ blocks: [aBlock("b1", words("good"))] });
    const note = await openNote();
    expect([linesOf(note), note.partProblem]).toEqual([["good"], problem]);
    await note.saveBlocks([put("b1", words("better"))]);
    await note.saveBlocks([put("b1", words("best"))]);
    expect(itemIds(db())).toHaveLength(2);
    expect(itemIds(db())).toContain(bad);
    expect(linesOf(note)).toEqual(["best"]);
  });
});

describe("files", () => {
  const png = (text: string) => new File([text], "photo.png", { type: "image/png" });

  it("go once nothing in the text shows them", async () => {
    locked();
    await addText({});
    const note = await openNote();
    const inline = await note.storeFile(png("one"), {}, true);
    await note.saveBlocks([put("b1", picture(inline.id), 0, null, "insert")]);
    await note.recordFile(inline);
    const listed = await note.storeFile(png("two"), {}, false);
    await note.recordFile(listed);
    expect(count(db(), "attachments")).toBe(2);

    await note.saveBlocks([{ op: "delete", blockId: "b1" }]);
    await vi.waitFor(() => expect([...files.keys()]).toEqual([listed.id]));
    expect(db().all("SELECT id FROM attachments")).toEqual([{ id: listed.id }]);
    expect(note.getContent().files.map((file) => file.id)).toEqual([listed.id]);
    expect([fileOpener(inline.id), typeof fileOpener(listed.id)]).toEqual([undefined, "function"]);
    note.close();
    expect(fileOpener(listed.id)).toBeUndefined();
  });

  it("that were only just stored stay, whatever is saved or read meanwhile", async () => {
    locked();
    await addText({ blocks: [aBlock("b1", words("one"))] });
    const note = await openNote();
    const inline = await note.storeFile(png("one"), {}, true);
    await note.saveBlocks([put("b1", words("two"))]);
    note.sync([await addText({ blocks: [aBlock("b1", words("two")), aBlock("z", words("theirs"), 1)] })]);
    await settle(note);
    await note.saveBlocks([put("b2", picture(inline.id), 5, null, "insert")]);
    await note.recordFile(inline);
    expect(note.getContent().files.map((file) => file.name)).toEqual(["photo.png"]);
    expect(files.has(inline.id)).toBe(true);
    expect((await openNote()).getContent().files.map((file) => file.id)).toEqual([inline.id]);
  });

  it("survive a read between being recorded and being saved", async () => {
    locked();
    await addText({});
    const note = await openNote();
    const listed = await note.storeFile(png("one"), {}, false);
    note.sync([await addText({ blocks: [aBlock("z", words("theirs"))] })]);
    await note.recordFile(listed);
    await settle(note);
    expect((await openNote()).getContent().files.map((file) => file.id)).toEqual([listed.id]);
  });

  it("aren't lost track of when the save that drops them fails", async () => {
    locked();
    await addText({});
    const note = await openNote();
    const inline = await note.storeFile(png("one"), {}, true);
    await note.saveBlocks([put("b1", picture(inline.id), 0, null, "insert")]);
    await note.recordFile(inline);
    db().all("CREATE TRIGGER stop BEFORE INSERT ON encrypted_items BEGIN SELECT RAISE(ABORT, 'disk full'); END");
    await expect(note.saveBlocks([{ op: "delete", blockId: "b1" }])).rejects.toThrow();
    expect(typeof fileOpener(inline.id)).toBe("function");
    db().all("DROP TRIGGER stop");
    await note.flush();
    expect(count(db(), "attachments")).toBe(0);
  });

  it("leave nothing when they are given up or deleted", async () => {
    locked();
    await addText({});
    const note = await openNote();
    await note.discardFile(await note.storeFile(png("one"), {}, true));
    const listed = await note.storeFile(png("two"), {}, false);
    await note.recordFile(listed);
    await note.deleteFile(listed.id);
    await vi.waitFor(() => expect(files.size).toBe(0));
    expect([count(db(), "attachments"), note.getContent().files]).toEqual([0, []]);
    expect(fileOpener(listed.id)).toBeUndefined();
  });
});

it("takes no more changes once it is shut", async () => {
  locked();
  await addText({ blocks: [aBlock("b1", words("mine"))] });
  const note = await openNote();
  note.close();
  note.setProperties({ summary: "An Undo pressed too late" });
  expect(note.getContent().properties).toEqual({});
  expect(hasUnsavedLockedNotes()).toBe(false);
});

describe("plain text put back by an older Dash", () => {
  const plain = () => [count(db(), "blocks"), count(db(), "edges")];

  it("leaves the search index once it is in", async () => {
    await ensureSearchIndex();
    locked();
    await addText({ blocks: [aBlock("b1", words("mine"))] });
    addBlock(db(), aBlock("n1", words("zorblequat"), 0));
    await primeSearchIndexLocal();
    const hits = () => db().all("SELECT body FROM search_index WHERE body LIKE '%zorblequat%'").length;
    expect(hits()).toBe(1);
    await openNote();
    await vi.waitFor(() => expect(hits()).toBe(0));
  });

  it("moves in when the note is next opened", async () => {
    locked();
    await addText({ blocks: [aBlock("b1", words("mine"))], properties: { summary: "Mine", custom: { p1: "a", p2: "same" } } });
    db().all("UPDATE pages SET properties = ?", [JSON.stringify({ emoji: "🌵", summary: "Theirs", custom: { p1: "b", p2: "same", p3: "c" } })]);
    addBlock(db(), aBlock("n1", words("outer"), 0));
    addBlock(db(), aBlock("n2", words("inner"), 0, "n1"));
    addBlock(db(), aBlock("n3", picture(FILE), 1));
    addBlock(db(), aBlock("b1", words("mine"), 2));
    db().insert("edges", { id: "e", source_block_id: "n1", target_id: "t", user_id: "u", type: "ref" });
    addFile(db(), FILE, { block_id: "n3" }, "beach.png", "sand");

    const note = await openNote();
    expect(linesOf(note)).toEqual(["mine", "Written while this note was locked", "Summary: Theirs", "Property: b", "outer", "  inner", ""]);
    expect(note.getContent().properties).toEqual({ summary: "Mine", custom: { p1: "a", p2: "same", p3: "c" } });
    expect(properties(db())).toEqual({ emoji: "🌵", encrypted: true });
    expect(plain()).toEqual([0, 0]);
    const [file] = note.getContent().files;
    expect([file.name, file.inline]).toEqual(["beach.png", true]);
    expect(note.getContent().blocks.some((block) => block.content.includes(file.id))).toBe(true);
    expect(db().all("SELECT id, file_name FROM attachments")).toEqual([{ id: file.id, file_name: "Locked file" }]);
    await vi.waitFor(() => expect(files.has(FILE)).toBe(false));
    expect(await (await fileOpener(file.id)!(files.get(file.id)!)).text()).toBe("sand");
    // Saved already, and there is nothing left to move.
    const [saved] = itemIds(db());
    expect(await reread()).toEqual(linesOf(note));
    expect(itemIds(db())).toEqual([saved]);
  });

  it("can come more than once, under the same ids too", async () => {
    locked();
    await addText({ blocks: [aBlock("b1", words("mine"))] });
    for (const text of ["first", "second", "second"]) {
      addBlock(db(), aBlock("n1", words(text)));
      (await openNote()).close();
    }
    const note = await openNote();
    expect(linesOf(note)).toEqual(["mine", "Written while this note was locked", "first", "Written while this note was locked", "second"]);
    const ids = note.getContent().blocks.map((block) => block.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("shows its words while a picture isn't here yet, and takes that in later, once", async () => {
    locked();
    await addText({ blocks: [aBlock("b1", words("mine"))] });
    addBlock(db(), aBlock("n1", words("caption"), 0));
    addBlock(db(), aBlock("n2", picture(FILE), 1));
    addFile(db(), FILE, { block_id: "n2" }, "beach.png", "sand");
    elsewhere.add(FILE);

    let note = await openNote();
    expect(note.getContent().blocks.filter((block) => block.content.includes(FILE))).toHaveLength(1);
    expect(db().all("SELECT id FROM blocks")).toEqual([{ id: "n2" }]);
    expect(db().all("SELECT id FROM attachments")).toEqual([{ id: FILE }]);
    note.close();
    // Nothing new, so nothing is written: two open devices would go on for ever.
    const before = itemIds(db());
    (await openNote()).close();
    expect(itemIds(db())).toEqual(before);

    elsewhere.clear();
    note = await openNote();
    expect(linesOf(note)).toEqual(["mine", "Written while this note was locked", "caption", ""]);
    const [file] = note.getContent().files;
    expect(note.getContent().blocks.filter((block) => block.content.includes(file.id))).toHaveLength(1);
    expect(JSON.stringify(note.getContent().blocks)).not.toContain(FILE);
    expect(count(db(), "blocks")).toBe(0);
    expect(await (await fileOpener(file.id)!(files.get(file.id)!)).text()).toBe("sand");
  });

  it("loses no picture when it can't be saved at first", async () => {
    locked();
    await addText({ blocks: [aBlock("b1", words("mine"))] });
    addBlock(db(), aBlock("n2", picture(FILE), 1));
    addFile(db(), FILE, { block_id: "n2" }, "beach.png", "sand");
    db().all("CREATE TRIGGER stop BEFORE INSERT ON encrypted_items BEGIN SELECT RAISE(ABORT, 'disk full'); END");
    const note = await openNote();
    expect([linesOf(note).length, note.isDirty, count(db(), "blocks")]).toEqual([3, true, 1]);
    db().all("DROP TRIGGER stop");
    await note.saveBlocks([put("b1", words("mine, more"))]);
    expect([count(db(), "blocks"), db().all("SELECT id FROM attachments")]).toEqual([0, note.getContent().files.map(({ id }) => ({ id }))]);
    const again = await openNote();
    expect(linesOf(again)).toEqual(["mine, more", "Written while this note was locked", ""]);
    const [file] = again.getContent().files;
    expect(again.getContent().blocks.some((block) => block.content.includes(file.id))).toBe(true);
    expect(files.has(file.id)).toBe(true);
  });

  it("isn't deleted when sync changes it on the way in", async () => {
    locked();
    await addText({});
    addBlock(db(), aBlock("n1", words("first")));
    db().all("UPDATE pages SET properties = ?", [JSON.stringify({ encrypted: true, summary: "s" })]);
    const run = db().writeTransaction;
    db().writeTransaction = (work) => {
      db().writeTransaction = run;
      db().all("UPDATE blocks SET content = ? WHERE id = 'n1'", [words("newer")]);
      db().all("UPDATE pages SET properties = ?", [JSON.stringify({ encrypted: true, summary: "newer", emoji: "🌵" })]);
      return run(work);
    };
    (await openNote()).close();
    const note = await openNote();
    expect(linesOf(note)).toEqual(expect.arrayContaining(["first", "newer", "Summary: newer"]));
    expect(properties(db())).toEqual({ encrypted: true, emoji: "🌵" });
  });
});

describe("reading again while there are unsaved edits", () => {
  /** Another device read the same row and saved, which takes that row's place. */
  const theirs = async (note: LockedNote, content: Partial<LockedContent>) => {
    const before = itemIds(db());
    const id = await addText(content);
    for (const old of before) db().all("DELETE FROM encrypted_items WHERE id = ?", [old]);
    note.sync([id]);
  };

  it("loses no property edit, nor the other device's", async () => {
    locked();
    const base = { summary: "old", custom: { p1: "a", p2: "b", p3: "c" }, banner: "x" };
    await addText({ blocks: [aBlock("b1", words("one"))], properties: base });
    const note = await openNote();
    note.setProperties({ summary: "mine", banner: undefined });
    note.setCustomValue("p1", "mine");
    note.setCustomValue("p3", undefined);
    // They changed the text and another property.
    await theirs(note, { blocks: [aBlock("b1", words("one"))], properties: { ...base, custom: { ...base.custom, p2: "theirs" }, bannerAlign: 5 } });
    await settle(note);
    expect(note.getContent().properties).toEqual({ summary: "mine", custom: { p1: "mine", p2: "theirs" }, bannerAlign: 5 });
    expect(linesOf(note)).toEqual(["one"]);
    expect(itemIds(db())).toHaveLength(1);
  });

  it("keeps both when both changed one property", async () => {
    locked();
    await addText({ properties: { summary: "old", custom: { p1: "a" } } });
    const note = await openNote();
    note.setProperties({ summary: "mine" });
    note.setCustomValue("p1", "mine too");
    await theirs(note, { properties: { summary: "theirs", custom: { p1: "theirs too" } } });
    await settle(note);
    expect(note.getContent().properties).toEqual({ summary: "mine", custom: { p1: "mine too" } });
    expect(linesOf(note).slice(1)).toEqual(["Summary: theirs", "Property: theirs too"]);
  });

  it("loses no text when a save is waiting behind the read", async () => {
    locked();
    const blocks = [aBlock("b1", words("one")), aBlock("b2", words("two"), 1), aBlock("b3", words("three"), 2)];
    await addText({ blocks });
    const note = await openNote();
    await theirs(note, { blocks: [blocks[0], aBlock("b2", words("two, theirs"), 1), aBlock("b3", words("three, theirs"), 2), aBlock("b4", words("four, theirs"), 3)] });
    await note.saveBlocks([put("b1", words("one, mine")), put("b2", words("two, mine"), 1), put("m", words("new, mine"), 9, null, "insert")]);
    const lines = linesOf(note);
    expect(lines).toEqual(expect.arrayContaining(["one, mine", "two, mine", "new, mine", "two, theirs", "three, theirs", "four, theirs"]));
    expect(new Set(lines).size).toBe(lines.length);
    expect(await reread()).toEqual(lines);
  });

  it("keeps the other device's words when the editor saves over them unseen", async () => {
    locked();
    await addText({ blocks: [aBlock("b1", words("one"))] });
    const note = await openNote();
    const row = { blockId: "b1", parentId: null, type: "text", content: words("one"), sortRank: rank(0) };
    await theirs(note, { blocks: [aBlock("b1", words("one, theirs"))] });
    await settle(note);
    await note.saveBlocks([put("b1", words("one, mine"))], new Map([["b1", row]]));
    await vi.waitFor(() => expect(linesOf(note)).toContain("one, mine"));
    expect(linesOf(note).at(-1)).toBe("one, theirs");
    // From now on the editor has seen everything.
    await note.saveBlocks([put("b1", words("one, mine, more"))], new Map([["b1", { ...row, content: words("one, mine") }]]));
    expect(linesOf(note)).toHaveLength(3);
  });

  it("takes an edit of text the editor did see as it is", async () => {
    locked();
    await addText({ blocks: [aBlock("b1", words("one"))] });
    const note = await openNote();
    await theirs(note, { blocks: [aBlock("b1", words("one, theirs"))] });
    await settle(note);
    await note.saveBlocks([put("b1", words("done"))], new Map([["b1", { blockId: "b1", parentId: null, type: "text", content: words("one, theirs"), sortRank: rank(0) }]]));
    expect(linesOf(note)).toEqual(["done"]);
  });
});
