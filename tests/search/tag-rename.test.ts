/// <reference types="vitest/globals" />

/** Search stores an item's tag names with it, so a rename has to reach the items. */

import { openTestDatabase } from "../tags/sqlite.helpers";

const store = vi.hoisted(() => ({ db: null as unknown as Record<string, unknown>, onChange: () => {}, tables: [] as string[] }));
vi.mock("@/lib/powersync/db", () => ({
  get db() {
    return store.db;
  },
}));

it("re-reads what carries a renamed tag, and leaves the rest alone", async () => {
  const sqlite = openTestDatabase();
  store.db = {
    ...sqlite,
    getOptional: async (sql: string, params?: unknown[]) => (await sqlite.getAll(sql, params))[0] ?? null,
    onChangeWithCallback: (handler: { onChange: () => void }, options: { tables: string[] }) => {
      store.onChange = handler.onChange;
      store.tables = options.tables;
    },
  };
  sqlite.insert("tags", { id: "a", name: "oldname", color: "sky" });
  sqlite.insert("pages", { id: "n1", title: "note", properties: "{}", updated_at: "2026-01-01" });
  sqlite.insert("tasks", { id: "t1", title: "task", state: "pending", updated_at: "2026-01-01" });
  sqlite.insert("tasks", { id: "t2", title: "other", state: "pending", updated_at: "2026-01-01" });
  sqlite.insert("entity_tags", { id: "l1", entity_id: "n1", entity_kind: "note", tag_id: "a" });
  sqlite.insert("entity_tags", { id: "l2", entity_id: "t1", entity_kind: "task", tag_id: "a" });

  const { ensureSearchIndex, primeSearchIndexLocal } = await import("@/lib/search/search-index");
  await ensureSearchIndex();
  await primeSearchIndexLocal();
  const found = async (term: string) =>
    (await sqlite.getAll<{ entity_id: string }>("SELECT entity_id FROM search_index WHERE search_index MATCH ? ORDER BY entity_id", [term])).map((r) => r.entity_id);
  expect(await found("oldname")).toEqual(["n1", "t1"]);

  await sqlite.execute("UPDATE tags SET name = 'newname' WHERE id = 'a'");
  await primeSearchIndexLocal();
  expect(await found("newname")).toEqual(["n1", "t1"]);
  expect(await found("oldname")).toEqual([]);
  expect(await found("other")).toEqual(["t2"]);
  expect(store.tables).toContain("tags");
}, 20_000); // Loading the index module is slow when the machine is busy.
