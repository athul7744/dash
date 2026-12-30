/// <reference types="vitest/globals" />

/** One locked note on two devices with a server between them, each with its own database. */

vi.mock("@/lib/powersync/db", async () => (await import("./locked.helpers")).dbModule);
vi.mock("@/lib/storage/local-blob-store", async () => (await import("./locked.helpers")).blobStoreModule);
vi.mock("@/lib/shared/auth", async () => (await import("./locked.helpers")).authModule);
vi.mock("@/lib/shared/logger", async () => (await import("./locked.helpers")).loggerModule);
vi.mock("@/lib/powersync/server-tables", async () => (await import("./locked.helpers")).serverTablesModule);
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

import { newKey } from "@/lib/encryption/crypto";
import type { BlockWrite } from "@/lib/notes/editor/block-diff";
import { addOtherText, type LockedBlock, type LockedContent } from "@/lib/notes/locked/content";
import { lockNote } from "@/lib/notes/locked/lock";
import { LockedNote } from "@/lib/notes/locked/open-note";
import type { TestDatabase } from "../../tags/sqlite.helpers";

import { aBlock, addBlock, addPage, asDatabase, count, device, doc, download, itemIds, outline, PAGE, properties, rank, upload, useNewDevice, words } from "./locked.helpers";

let keys: Map<string, CryptoKey>;
let phone: TestDatabase;
let laptop: TestDatabase;
let server: TestDatabase;
let open: LockedNote[];

beforeEach(async () => {
  const key = await newKey();
  keys = new Map([["k1", key]]);
  [phone, laptop, server] = [1, 2, 3].map(() => {
    useNewDevice();
    return device.db;
  });
  device.db = phone;
  addPage(phone, { summary: "Base" });
  addBlock(phone, aBlock("b1", words("one"), 0));
  addBlock(phone, aBlock("b2", words("two"), 1));
  addBlock(phone, aBlock("b3", words("inside two"), 0, "b2"));
  await lockNote(PAGE, { id: "k1", key });
  sync();
  open = [];
});
afterEach(() => open.forEach((note) => note.close()));

/** Both upload, then both download: each hears of the other's change at the same time. */
function sync() {
  for (const each of [phone, laptop]) upload(each, server);
  for (const each of [phone, laptop]) download(server, each);
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 4));
async function openOn(db: TestDatabase) {
  const note = await LockedNote.open(PAGE, keys, asDatabase(db));
  open.push(note);
  return note;
}
const put = (id: string, text: string, at = 0, parentId: string | null = null, op: "insert" | "update" = "update"): BlockWrite => ({ op, row: { blockId: id, parentId, type: "text", content: words(text), sortRank: rank(at) } });
const linesOf = (note: LockedNote) => outline(note.getContent().blocks);

/** Lets both open notes hear of each other until neither writes any more. */
async function untilQuiet(notes: LockedNote[]) {
  for (let round = 1; round <= 10; round++) {
    sync();
    for (const [i, db] of [phone, laptop].entries()) notes[i]?.sync(itemIds(db));
    await tick();
    await Promise.all(notes.map((note) => note.flush()));
    if (count(phone, "ps_crud") + count(laptop, "ps_crud") === 0) return round;
  }
  throw new Error("The two devices never stopped answering each other");
}

it("keeps both texts, and both devices end with the same one", async () => {
  const [a, b] = [await openOn(phone), await openOn(laptop)];
  await a.saveBlocks([put("b1", "one, by phone"), put("p1", "phone outer", 5, null, "insert"), put("p2", "phone inner", 0, "p1", "insert"), put("p3", "phone innermost", 0, "p2", "insert")]);
  a.setProperties({ summary: "By phone" });
  await a.flush();
  await tick();
  await b.saveBlocks([put("l1", "laptop line", 5, null, "insert")]);
  b.setProperties({ summary: "By laptop" });
  await b.flush();

  expect(await untilQuiet([a, b])).toBeLessThanOrEqual(4);
  const lines = linesOf(a);
  expect(lines).toEqual(linesOf(b));
  expect(lines).toEqual(["one", "two", "  inside two", "laptop line", expect.stringMatching(/^Also saved on another device, \d{4}-\d\d-\d\d \d\d:\d\d UTC$/), "Summary: By phone", "one, by phone", "phone outer", "  phone inner", "    phone innermost"]);
  expect(a.getContent()).toEqual(b.getContent());
  expect(a.getContent().properties.summary).toBe("By laptop");
  expect(itemIds(server)).toHaveLength(1);
  const fresh = await openOn(laptop);
  expect(linesOf(fresh)).toEqual(lines);
});

it("repeats nothing over many rounds of saving at once", async () => {
  const [a, b] = [await openOn(phone), await openOn(laptop)];
  for (let round = 0; round < 6; round++) {
    await a.saveBlocks([put(`p${round}`, `phone ${round}`, 10 + round, null, "insert")]);
    await tick();
    await b.saveBlocks([put(`l${round}`, `laptop ${round}`, 10 + round, null, "insert")]);
    await untilQuiet([a, b]);
    expect(linesOf(a)).toEqual(linesOf(b));
  }
  const lines = linesOf(a).filter((line) => !line.startsWith("Also saved"));
  expect(new Set(lines).size).toBe(lines.length);
  expect(lines).toEqual(expect.arrayContaining(Array.from({ length: 6 }, (_, round) => [`phone ${round}`, `laptop ${round}`]).flat()));
  expect(a.getContent().blocks.map((block) => block.id).sort()).toEqual([...new Set(a.getContent().blocks.map((block) => block.id))].sort());
});

it.each(Array.from({ length: 25 }, (_, seed) => seed + 1))("loses no line in any order of edits and syncs (%i)", async (seed) => {
  // The same "random" run each time.
  let state = seed;
  const pick = (n: number) => (state = (state * 48271) % 2147483647) % n;
  const devices = [{ db: phone, note: await openOn(phone) }, { db: laptop, note: await openOn(laptop) }];
  const written: string[] = [];
  for (let step = 0; step < 30; step++) {
    const { db, note } = devices[pick(2)];
    const does = pick(6);
    if (does < 3) {
      const text = `line ${step}`;
      written.push(text);
      const parents = note.getContent().blocks;
      const saving = note.saveBlocks([put(`s${step}`, text, step + 5, pick(2) ? parents[pick(parents.length)].id : null, "insert"), put("b1", `one ${step}`)]);
      if (pick(2)) await saving;
    } else if (does === 3) note.setProperties({ summary: `summary ${step}` });
    else if (does === 4) {
      upload(db, server);
      download(server, db);
      note.sync(itemIds(db));
    } else await tick();
  }
  await Promise.all(devices.map(({ note }) => note.flush()));
  const [a, b] = devices.map(({ note }) => note);
  await untilQuiet([a, b]);
  expect(linesOf(a)).toEqual(linesOf(b));
  const lines = linesOf(a).map((line) => line.trim());
  expect(written.filter((text) => !lines.includes(text))).toEqual([]);
  const ids = a.getContent().blocks.map((block) => block.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(linesOf(await openOn(phone))).toEqual(linesOf(a));
});

it("merges the same way on devices that open the note later, one after the other", async () => {
  const [a, b] = [await openOn(phone), await openOn(laptop)];
  await a.saveBlocks([put("p1", "phone", 5, null, "insert")]);
  await tick();
  await b.saveBlocks([put("l1", "laptop", 5, null, "insert")]);
  sync();
  expect(itemIds(phone)).toHaveLength(2);
  // Both merge without having heard of the other's merge, then the two merges meet.
  const [c, d] = [await openOn(phone), await openOn(laptop)];
  expect(linesOf(c)).toEqual(linesOf(d));
  sync();
  expect(itemIds(phone)).toHaveLength(2);
  const e = await openOn(phone);
  expect(linesOf(e)).toEqual(linesOf(c));
  expect(itemIds(phone)).toHaveLength(1);
});

it("keeps an edit made on one device while the other merged", async () => {
  const [a, b] = [await openOn(phone), await openOn(laptop)];
  await a.saveBlocks([put("b1", "one, by phone")]);
  await tick();
  await b.saveBlocks([put("b1", "one, by laptop")]);
  sync();
  b.sync(itemIds(laptop));
  await tick();
  await a.saveBlocks([put("b2", "two, by phone", 1)]);
  await untilQuiet([a, b]);
  expect(linesOf(a)).toEqual(linesOf(b));
  expect(linesOf(a)).toEqual(expect.arrayContaining(["one, by phone", "one, by laptop", "two, by phone", "  inside two"]));
});

it("moves text put back by an older Dash in once, though both devices do it", async () => {
  addBlock(server, aBlock("n1", words("old outer"), 0));
  addBlock(server, aBlock("n2", words("old inner"), 0, "n1"));
  server.all("UPDATE pages SET properties = ?", [JSON.stringify({ emoji: "🌵", summary: "By an old Dash" })]);
  for (const db of [phone, laptop]) download(server, db);
  const notes = [await openOn(phone), await openOn(laptop)];
  await untilQuiet(notes);
  expect(linesOf(notes[0])).toEqual(["one", "two", "  inside two", "Written while this note was locked", "Summary: By an old Dash", "old outer", "  old inner"]);
  expect(notes[1].getContent()).toEqual(notes[0].getContent());
  expect([count(server, "blocks"), properties(server)]).toEqual([0, { emoji: "🌵", encrypted: true }]);
});

it("keeps both when two devices lock the same note apart", async () => {
  // Back to a plain note that both have.
  const key = { id: "k1", key: keys.get("k1")! };
  for (const db of [phone, laptop]) {
    db.all("DELETE FROM encrypted_items");
    db.all("UPDATE pages SET properties = '{}'");
    addBlock(db, aBlock("b1", words("shared")));
    db.all("DELETE FROM ps_crud");
  }
  server.all("DELETE FROM encrypted_items");
  addBlock(server, aBlock("b1", words("shared")));
  addBlock(laptop, aBlock("l1", words("laptop only"), 3));
  await lockNote(PAGE, key, asDatabase(phone));
  await lockNote(PAGE, key, asDatabase(laptop));
  sync();
  const notes = [await openOn(phone), await openOn(laptop)];
  await untilQuiet(notes);
  expect(linesOf(notes[0]).filter((line) => !line.startsWith("Also saved"))).toEqual(["shared", "laptop only"]);
  expect(notes[1].getContent()).toEqual(notes[0].getContent());
});

describe("addOtherText", () => {
  const note = (blocks: LockedBlock[], over: Partial<LockedContent> = {}): LockedContent => ({ blocks, properties: {}, files: [], ...over });
  const other = (blocks: LockedBlock[], over: Partial<LockedContent> = {}) => ({ id: "r1", heading: "Other", ...note(blocks, over) });

  it("adds nothing for empty lines", () => {
    const before = note([aBlock("a", words("one"))]);
    expect(addOtherText(before, other([aBlock("a", words("one")), aBlock("e", doc({ type: "paragraph" })), aBlock("f", doc())])).blocks).toBe(before.blocks);
  });

  it("adds lines in the order they are read, not the order they were made", () => {
    const added = addOtherText(note([aBlock("a", words("one"))]), other([aBlock("z", words("third"), 9), aBlock("y", words("inner"), 0, "x"), aBlock("x", words("second"), 4)]));
    expect(outline(added.blocks)).toEqual(["one", "Other", "second", "  inner", "third"]);
  });

  it("keeps blocks that lie inside each other in a loop", () => {
    const added = addOtherText(note([]), other([aBlock("x", words("ex"), 0, "y"), aBlock("y", words("why"), 0, "x")]));
    expect(added.blocks).toHaveLength(3);
  });

  it("keeps a child whose parent the note already has", () => {
    const parent = aBlock("p", words("parent"));
    expect(outline(addOtherText(note([parent]), other([parent, aBlock("c", words("child"), 0, "p")])).blocks)).toEqual(["parent", "Other", "child"]);
  });

  it("changes nothing the second time", () => {
    const copy = other([aBlock("x", words("ex")), aBlock("y", words("why"), 0, "x")], { properties: { summary: "s", custom: { p: "q" } } });
    const once = addOtherText(note([aBlock("a", words("one"))], { properties: { summary: "t", custom: { p: "r" } } }), copy);
    expect(addOtherText(once, copy)).toEqual(once);
  });
});
