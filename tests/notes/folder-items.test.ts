/// <reference types="vitest/globals" />

/** Moving and deleting folders and notes together: many random vaults, each result checked against plain rules, and each undone. */

import type { TestDatabase } from "../tags/sqlite.helpers";

const h = vi.hoisted(() => ({ db: null as unknown as TestDatabase }));
vi.mock("@/lib/powersync/db", () => ({ get db() { return h.db; } }));
vi.mock("@/lib/powersync/server-tables", async (original) => ({ ...(await original<object>()), requireServerTable: async () => {} }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: () => Promise.resolve("u") }));

import { deleteItems } from "@/lib/notes/delete-items";
import { buildFolderTree, flattenFolders, isInside, MAX_FOLDER_LEVELS, type FolderRow } from "@/lib/notes/folder-tree";
import { FolderPlaceError, moveItems, undoMove } from "@/lib/notes/folders";

import { openTestDatabase } from "../tags/sqlite.helpers";

type Page = { id: string; folder_id: string | null; deleted_at: string | null; properties: string };
const readFolders = () => h.db.all<FolderRow>("SELECT id, name, color, parent_id, sort_rank FROM folders ORDER BY id");
const readPages = () => h.db.all<Page>("SELECT id, title, folder_id, deleted_at, properties FROM pages ORDER BY id");

/** The same numbers for the same seed, so a failure can be run again. */
function randomFrom(seed: number) {
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  return { below: (n: number) => Math.floor(next() * n), some: <T>(from: T[], chance: number) => from.filter(() => next() < chance) };
}

const KINDS = ["{}", '{"favorite":true,"emoji":"leaf"}', '{"encrypted":true}', '{"bannerAlign":20,"summary":"“quotes” & <tags>"}', "{}"];

/** Folders up to five deep, some of one name or none, and notes of every kind in and out of them. */
function makeVault(seed: number) {
  const random = randomFrom(seed);
  h.db = openTestDatabase();
  const depth = new Map<string | null, number>([[null, 0]]);
  for (let i = 0; i < 12; i++) {
    const places = [...depth].filter(([, level]) => level < MAX_FOLDER_LEVELS).map(([id]) => id);
    // The last made is the likely parent, so that deep chains come up.
    const parent = random.below(2) ? places.at(-1)! : places[random.below(places.length)];
    const id = `f${String(i).padStart(2, "0")}`;
    h.db.insert("folders", { id, name: [`Folder ${i}`, "Same name", "", "日本 🌿"][random.below(4)], color: random.below(4) ? "sky" : null, parent_id: parent, sort_rank: id });
    depth.set(id, depth.get(parent)! + 1);
  }
  const folders = [...depth.keys()];
  for (let i = 0; i < 30; i++) {
    const isTrashed = random.below(6) === 0;
    h.db.insert("pages", { id: `n${String(i).padStart(2, "0")}`, title: random.below(8) ? `Note ${i}` : null, properties: KINDS[i % KINDS.length], folder_id: folders[random.below(folders.length)], deleted_at: isTrashed ? "2026-01-01T00:00:00Z" : null });
  }
  const before = { folders: readFolders(), pages: readPages() };
  const picked = {
    folderIds: random.some(before.folders.map((folder) => folder.id), 0.25),
    pageIds: random.some(before.pages.filter((page) => !page.deleted_at).map((page) => page.id), 0.2),
  };
  return { random, before, picked };
}

const SEEDS = Array.from({ length: 120 }, (_, i) => i + 1);

it("moves all of them or none, and puts them back", async () => {
  let moved = 0;
  let refused = 0;
  for (const seed of SEEDS) {
    const { random, before, picked } = makeVault(seed);
    const to = [null, ...before.folders.map((folder) => folder.id)][random.below(before.folders.length + 1)];
    try {
      const undo = await moveItems(picked, to);
      moved++;
      for (const row of readFolders()) expect([seed, row.id, row.parent_id]).toEqual([seed, row.id, picked.folderIds.includes(row.id) ? to : before.folders.find((f) => f.id === row.id)!.parent_id]);
      for (const row of readPages()) expect([seed, row.id, row.folder_id]).toEqual([seed, row.id, picked.pageIds.includes(row.id) ? to : before.pages.find((p) => p.id === row.id)!.folder_id]);
      const all = flattenFolders(buildFolderTree(readFolders()));
      expect(all).toHaveLength(before.folders.length);
      expect(Math.max(...all.map((folder) => folder.depth))).toBeLessThan(MAX_FOLDER_LEVELS);
      await undoMove(undo);
    } catch (error) {
      if (!(error instanceof FolderPlaceError)) throw error;
      refused++;
    }
    expect({ folders: readFolders(), pages: readPages() }).toEqual(before);
  }
  // Both happened often enough to mean something.
  expect(Math.min(moved, refused)).toBeGreaterThan(20);
});

it.each([false, true])("deletes them, with what is inside: %s, and brings everything back", async (withContents) => {
  for (const seed of SEEDS) {
    const { before, picked } = makeVault(seed);
    const isGone = (id: string | null) => id !== null && picked.folderIds.some((top) => (withContents ? isInside(before.folders, id, top) : id === top));
    const parentOf = (id: string | null) => before.folders.find((folder) => folder.id === id)?.parent_id ?? null;
    /** The nearest folder above that is still there. */
    const up = (id: string | null): string | null => (isGone(id) ? up(parentOf(id)) : id);

    const undo = await deleteItems(picked, withContents);
    expect(readFolders().map((row) => [seed, row.id, row.parent_id])).toEqual(before.folders.filter((row) => !isGone(row.id)).map((row) => [seed, row.id, up(row.parent_id)]));
    for (const row of readPages()) {
      const was = before.pages.find((page) => page.id === row.id)!;
      const isTrashed = was.deleted_at !== null || picked.pageIds.includes(row.id) || (withContents && isGone(was.folder_id));
      expect([seed, row.id, row.folder_id, row.deleted_at !== null, row.properties]).toEqual([seed, row.id, isGone(was.folder_id) ? null : was.folder_id, isTrashed, was.properties]);
    }
    await undo();
    expect({ folders: readFolders(), pages: readPages() }).toEqual(before);
  }
});

it("leaves alone what was moved again before Undo", async () => {
  h.db = openTestDatabase();
  for (const id of ["a", "b", "c"]) h.db.insert("folders", { id, name: id, sort_rank: id });
  for (const id of ["n1", "n2"]) h.db.insert("pages", { id, properties: "{}", folder_id: "a" });
  const undo = await moveItems({ folderIds: [], pageIds: ["n1", "n2"] }, "b");
  await moveItems({ folderIds: [], pageIds: ["n1"] }, "c");
  await undoMove(undo);
  expect(readPages().map((page) => page.folder_id)).toEqual(["c", "a"]);
});
