/// <reference types="vitest/globals" />

/** Keeping the search index up with the tables, on real SQLite. */

import { createNoteDocumentFromText } from "@/lib/notes/notes-content";
import { openTestDatabase } from "../tags/sqlite.helpers";

const store = vi.hoisted(() => ({ db: null as unknown as Record<string, unknown> }));
vi.mock("@/lib/powersync/db", () => ({
  get db() {
    return store.db;
  },
}));

it("reads each note's blocks in order, and catches a change made while it was reading", async () => {
  const sqlite = openTestDatabase();
  // One change lands in the middle of a run: just after the run has read the pages.
  let midRun: (() => void) | null = null;
  store.db = {
    ...sqlite,
    onChangeWithCallback: () => {},
    async getAll(sql: string, params?: unknown[]) {
      const rows = await sqlite.getAll(sql, params);
      if (/FROM pages WHERE .*search_seen/.test(sql)) {
        midRun?.();
        midRun = null;
      }
      return rows;
    },
  };
  const text = (value: string) => JSON.stringify(createNoteDocumentFromText(value));
  // More notes than one batch holds, each with its blocks saved last one first.
  for (let n = 0; n < 150; n++) {
    sqlite.insert("pages", { id: `n${n}`, title: `Note ${n}`, properties: "{}", updated_at: "2026-01-01" });
    sqlite.insert("blocks", { id: `n${n}-2`, page_id: `n${n}`, content: text("harbour"), sort_rank: "b", updated_at: "2026-01-01" });
    sqlite.insert("blocks", { id: `n${n}-1`, page_id: `n${n}`, content: text("quiet"), sort_rank: "a", updated_at: "2026-01-01" });
  }
  sqlite.insert("tasks", { id: "t1", title: "Buy milk", state: "pending", updated_at: "2026-01-01" });

  const { CHANGED_NOTES_SQL, ensureSearchIndex, primeSearchIndexLocal } = await import("@/lib/search/search-index");
  const { searchEntities } = await import("@/lib/search/query");
  await ensureSearchIndex();
  await primeSearchIndexLocal();
  expect(await searchEntities('"quiet harbour"', { limit: 500 })).toHaveLength(150);
  expect(await searchEntities('"harbour quiet"', { limit: 500 })).toHaveLength(0);

  midRun = () => sqlite.all("UPDATE tasks SET title = 'Buy oat milk', updated_at = '2026-01-03' WHERE id = 't1'");
  await sqlite.execute("UPDATE pages SET updated_at = '2026-01-02' WHERE id = 'n0'");
  await primeSearchIndexLocal();
  await primeSearchIndexLocal();
  expect((await searchEntities("oat")).map((hit) => hit.id)).toEqual(["t1"]);

  // Edited offline elsewhere: it arrives with an older time than what is here.
  await sqlite.execute("UPDATE blocks SET content = ? WHERE id = 'n5-1'", [text("lighthouse")]);
  await sqlite.execute("UPDATE pages SET updated_at = '2026-01-01T10:00' WHERE id = 'n5'");
  await sqlite.execute("UPDATE tasks SET title = 'Buy rice', updated_at = '2025-12-31' WHERE id = 't1'");
  await primeSearchIndexLocal();
  expect((await searchEntities("lighthouse")).map((hit) => hit.id)).toEqual(["n5"]);
  expect(await searchEntities('"quiet harbour"', { limit: 500 })).toHaveLength(149);
  expect((await searchEntities("rice")).map((hit) => hit.id)).toEqual(["t1"]);

  // Into the trash and back, with the time it had.
  await sqlite.execute("UPDATE pages SET deleted_at = '2026-01-04' WHERE id = 'n5'");
  await primeSearchIndexLocal();
  expect(await searchEntities("lighthouse")).toEqual([]);
  await sqlite.execute("UPDATE pages SET deleted_at = NULL WHERE id = 'n5'");
  await primeSearchIndexLocal();
  expect((await searchEntities("lighthouse")).map((hit) => hit.id)).toEqual(["n5"]);

  // Nothing changed, nothing read again.
  expect(await sqlite.getAll(CHANGED_NOTES_SQL)).toEqual([]);
}, 30_000);
