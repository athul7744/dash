/// <reference types="vitest/globals" />

/** Folders: the tree made from their rows, and what each write leaves behind. */

vi.mock("@/lib/powersync/server-tables", async (original) => ({ ...(await original<object>()), requireServerTable: async () => {} }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: () => Promise.resolve("u") }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));

import { folderClause } from "@/hooks/use-notes";
import { buildFolderTree, fitsInside, flattenFolders, folderPath, isInside, type FolderRow } from "@/lib/notes/folder-tree";
import { createFolder, deleteFolder, moveFolder, restoreDeletedFolder, setPageFolder, updateFolder } from "@/lib/notes/folders";

import { openTestDatabase, type TestDatabase } from "../tags/sqlite.helpers";

const row = (id: string, parent_id: string | null = null, over: Partial<FolderRow> = {}): FolderRow => ({ id, name: id, color: "sky", parent_id, sort_rank: id, ...over });
const names = (rows: FolderRow[], counts?: Map<string, number>) => flattenFolders(buildFolderTree(rows, counts)).map((f) => `${"-".repeat(f.depth)}${f.id}`);

describe("the tree", () => {
  it("nests folders, in their own order", () => {
    expect(names([row("b"), row("a"), row("a2", "a"), row("a1", "a"), row("deep", "a1")])).toEqual(["a", "-a1", "--deep", "-a2", "b"]);
  });

  it("counts what is further in", () => {
    const [a] = buildFolderTree([row("a"), row("b", "a"), row("c", "b")], new Map([["a", 1], ["c", 3]]));
    expect([a.count, a.total, a.children[0].count, a.children[0].total]).toEqual([1, 4, 0, 3]);
  });

  it("shows a folder whose parent isn't here at the top", () => {
    expect(names([row("a", "gone"), row("b", "a")])).toEqual(["a", "-b"]);
  });

  it("shows every folder of a loop once, the same whatever the order of the rows", () => {
    const loop = [row("a", "c"), row("b", "a"), row("c", "b"), row("tail", "b"), row("self", "self")];
    const shown = names(loop);
    expect([...shown].map((name) => name.replace(/-/g, "")).sort()).toEqual(["a", "b", "c", "self", "tail"]);
    expect(names([...loop].reverse())).toEqual(shown);
  });

  it("gives the way down to a folder", () => {
    const tree = buildFolderTree([row("a"), row("b", "a"), row("c", "b")]);
    expect(folderPath(tree, "c").map((f) => f.id)).toEqual(["a", "b", "c"]);
    expect(folderPath(tree, "gone")).toEqual([]);
  });

  it("knows what is inside what, and ends on a loop", () => {
    const rows = [row("a"), row("b", "a"), row("x", "y"), row("y", "x")];
    expect(isInside(rows, "b", "a")).toBe(true);
    expect(isInside(rows, "a", "a")).toBe(true);
    expect(isInside(rows, "a", "b")).toBe(false);
    expect(isInside(rows, null, "a")).toBe(false);
    expect(isInside(rows, "x", "a")).toBe(false);
  });
});

describe("how deep folders go", () => {
  // l1 > l2 > l3 > l4 > l5, and a branch of two: b1 > b2.
  const deep = [row("l1"), row("l2", "l1"), row("l3", "l2"), row("l4", "l3"), row("l5", "l4"), row("b1"), row("b2", "b1")];

  it("lets a new folder be the fifth, not the sixth", () => {
    expect(fitsInside(deep, "l4")).toBe(true);
    expect(fitsInside(deep, "l5")).toBe(false);
    expect(fitsInside(deep, null)).toBe(true);
  });

  it("counts the deepest folder in a branch being moved", () => {
    expect(fitsInside(deep, "l3", "b1")).toBe(true);
    expect(fitsInside(deep, "l4", "b1")).toBe(false);
    expect(fitsInside(deep, "l4", "b2")).toBe(true);
  });

  it("lets a branch already past the limit move, but no deeper", () => {
    const past = [...deep, row("l6", "l5"), row("l7", "l6")];
    expect(names(past)).toHaveLength(9);
    expect(fitsInside(past, "l6")).toBe(false);
    expect(fitsInside(past, "l4", "l6")).toBe(true);
    expect(fitsInside(past, null, "l2")).toBe(true);
    expect(fitsInside(past, "b1", "l2")).toBe(true);
    expect(fitsInside(past, "b2", "l2")).toBe(false);
  });
});

describe("the writes", () => {
  let db: TestDatabase;
  const parentOf = async (id: string) => (await db.getAll<{ parent_id: string | null }>("SELECT parent_id FROM folders WHERE id = ?", [id]))[0]?.parent_id;
  const folderOf = async (id: string) => (await db.getAll<{ folder_id: string | null }>("SELECT folder_id FROM pages WHERE id = ?", [id]))[0].folder_id;

  beforeEach(() => {
    db = openTestDatabase();
    const folder = (id: string, parent_id: string | null) => db.insert("folders", { id, user_id: "u", name: id, color: "sky", parent_id, sort_rank: id, created_at: "2026-01-01", updated_at: "2026-01-01" });
    folder("work", null);
    folder("project", "work");
    folder("old", "project");
    db.insert("pages", { id: "n1", title: "one", folder_id: "project", updated_at: "2020-01-01" });
    db.insert("pages", { id: "n2", title: "two", folder_id: "old", updated_at: "2020-01-01" });
    db.insert("pages", { id: "n3", title: "three", folder_id: "gone", updated_at: "2020-01-01" });
  });

  it("adds a folder after the others in the same place", async () => {
    const a = await createFolder({ name: "A", color: "rose", parentId: "work" }, db);
    const b = await createFolder({ name: "B", color: "rose", parentId: "work" }, db);
    const rows = await db.getAll<FolderRow & { user_id: string }>("SELECT * FROM folders");
    expect(rows.find((r) => r.id === a)).toMatchObject({ name: "A", color: "rose", parent_id: "work", user_id: "u" });
    const order = flattenFolders(buildFolderTree(rows)).map((f) => f.id);
    expect(order.indexOf(b)).toBeGreaterThan(order.indexOf(a));
  });

  it("changes a name or a color alone", async () => {
    await updateFolder("old", { name: "New" }, db);
    await updateFolder("old", { color: "rose" }, db);
    expect((await db.getAll("SELECT name, color FROM folders WHERE id = 'old'"))[0]).toMatchObject({ name: "New", color: "rose" });
  });

  it("moves a folder, and refuses to put it inside itself", async () => {
    await expect(moveFolder("work", "old", db)).rejects.toThrow("inside itself");
    await expect(moveFolder("work", "work", db)).rejects.toThrow("inside itself");
    expect(await parentOf("work")).toBeNull();
    await moveFolder("old", null, db);
    expect(await parentOf("old")).toBeNull();
  });

  it("refuses a sixth level, made or moved, and changes nothing", async () => {
    const four = await createFolder({ name: "4", color: "sky", parentId: "old" }, db);
    const five = await createFolder({ name: "5", color: "sky", parentId: four }, db);
    await expect(createFolder({ name: "6", color: "sky", parentId: five }, db)).rejects.toThrow("5 levels deep");
    const other = await createFolder({ name: "other", color: "sky" }, db);
    await expect(moveFolder("work", other, db)).rejects.toThrow("5 levels deep");
    expect(await parentOf("work")).toBeNull();
    expect(await db.getAll("SELECT id FROM folders")).toHaveLength(6);
  });

  it("files a note without changing its date", async () => {
    await setPageFolder("n1", "work", db);
    expect((await db.getAll("SELECT folder_id, updated_at FROM pages WHERE id = 'n1'"))[0]).toEqual({ folder_id: "work", updated_at: "2020-01-01" });
  });

  it("deletes the folder alone: its folders move up, its notes are kept", async () => {
    await deleteFolder("project", db);
    expect(await parentOf("old")).toBe("work");
    expect(await folderOf("n1")).toBeNull();
    expect(await folderOf("n2")).toBe("old");
    expect(await deleteFolder("project", db)).toBeNull();
  });

  it("puts a deleted folder back with what was in it, but not what has moved since", async () => {
    db.insert("pages", { id: "n4", title: "four", folder_id: "project" });
    const deleted = (await deleteFolder("project", db))!;
    await setPageFolder("n4", "work", db);
    await restoreDeletedFolder(deleted, db);
    expect(await parentOf("project")).toBe("work");
    expect(await parentOf("old")).toBe("project");
    expect(await folderOf("n1")).toBe("project");
    expect(await folderOf("n4")).toBe("work");
  });

  it("counts a note in a folder that is gone as unfiled", async () => {
    const pick = async (filter: Parameters<typeof folderClause>[0]) => {
      const { sql, params } = folderClause(filter);
      return (await db.getAll<{ id: string }>(`SELECT id FROM pages WHERE 1 ${sql} ORDER BY id`, params)).map((r) => r.id);
    };
    expect(await pick("unfiled")).toEqual(["n3"]);
    expect(await pick({ folderId: "project" })).toEqual(["n1"]);
    expect(await pick(null)).toHaveLength(3);
  });
});
