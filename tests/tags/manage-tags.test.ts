/// <reference types="vitest/globals" />

/** Deleting a tag, and Undo: the tag and every link come back exactly as they were. */

vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: () => Promise.resolve("u") }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));

import { deleteTag, recolorTag, renameTag, restoreDeletedTag } from "@/lib/tags/manage-tags";

import { openTestDatabase, type TestDatabase } from "./sqlite.helpers";

let db: TestDatabase;
const tags = () => db.getAll<{ id: string }>("SELECT * FROM tags ORDER BY id");
const links = () => db.getAll<{ id: string }>("SELECT * FROM entity_tags ORDER BY id");
const touched = async (table: string, id: string) => (await db.getAll<{ updated_at: string }>(`SELECT updated_at FROM ${table} WHERE id = ?`, [id]))[0].updated_at !== "2020-01-01";

beforeEach(() => {
  db = openTestDatabase();
  db.insert("tags", { id: "a", user_id: "u", name: "work", color: "sky", created_at: "2026-01-01" });
  db.insert("tags", { id: "b", user_id: "u", name: "home", color: "rose", created_at: "2026-01-02" });
  db.insert("tasks", { id: "t1", title: "t", state: "pending", updated_at: "2020-01-01" });
  db.insert("blocks", { id: "b1", type: "bookmark", updated_at: "2020-01-01" });
  db.insert("pages", { id: "n1", title: "n", updated_at: "2020-01-01" });
  const link = (id: string, entity_id: string, entity_kind: string, tag_id: string) => db.insert("entity_tags", { id, user_id: "u", entity_id, entity_kind, tag_id });
  link("l1", "t1", "task", "a");
  link("l2", "b1", "bookmark", "a");
  link("l3", "t1", "task", "b");
});

describe("deleteTag", () => {
  it("removes the tag and its links, and no other tag's", async () => {
    await deleteTag("a", db);
    expect((await tags()).map((t) => t.id)).toEqual(["b"]);
    expect((await links()).map((l) => l.id)).toEqual(["l3"]);
  });

  it("touches what carried it, so search drops the name, and nothing else", async () => {
    await deleteTag("a", db);
    expect(await touched("tasks", "t1")).toBe(true);
    expect(await touched("blocks", "b1")).toBe(true);
    expect(await touched("pages", "n1")).toBe(false);
  });

  it("does nothing for a tag already gone", async () => {
    expect(await deleteTag("missing", db)).toBeNull();
    expect(await links()).toHaveLength(3);
  });
});

describe("restoreDeletedTag", () => {
  it("puts back the same rows under the same ids", async () => {
    const before = { tags: await tags(), links: await links() };
    const deleted = await deleteTag("a", db);
    await restoreDeletedTag(deleted!, db);
    expect({ tags: await tags(), links: await links() }).toEqual(before);
  });

  it("is harmless twice", async () => {
    const before = await links();
    const deleted = await deleteTag("a", db);
    await restoreDeletedTag(deleted!, db);
    await restoreDeletedTag(deleted!, db);
    expect(await links()).toEqual(before);
    expect(await tags()).toHaveLength(2);
  });
});

it("renames and recolors only that tag", async () => {
  await renameTag("a", "office", db);
  await recolorTag("a", "lime", db);
  expect(await tags()).toMatchObject([{ id: "a", name: "office", color: "lime" }, { id: "b", name: "home", color: "rose" }]);
});
