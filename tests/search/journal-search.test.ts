/// <reference types="vitest/globals" />

/** Journal entries in the search index: found by what they say, named by their date. */

import { createNoteDocumentFromText } from "@/lib/notes/notes-content";
import { openTestDatabase } from "../tags/sqlite.helpers";

const store = vi.hoisted(() => ({ db: null as unknown as Record<string, unknown> }));
vi.mock("@/lib/powersync/db", () => ({
  get db() {
    return store.db;
  },
}));

it("indexes days that have text, and keeps up with them", async () => {
  const sqlite = openTestDatabase();
  store.db = { ...sqlite, onChangeWithCallback: () => {} };
  const text = (value: string) => JSON.stringify(createNoteDocumentFromText(value));
  const journal = (id: string, key: string, title: string, body: string | null) => {
    sqlite.insert("pages", { id, title: `Journal · ${title}`, properties: JSON.stringify({ kind: "journal", key }), updated_at: "2026-01-01" });
    if (body !== null) sqlite.insert("blocks", { id: `${id}-b`, page_id: id, content: text(body), sort_rank: "a", updated_at: "2026-01-01" });
  };
  journal("d1", "2025-03-03", "Mon, Mar 3, 2025", "Planted the lemon tree");
  journal("d2", "2025-03-10", "Mon, Mar 10, 2025", null);
  sqlite.insert("pages", { id: "n1", title: "Lemon cake", properties: "{}", updated_at: "2026-01-01" });

  const { ensureSearchIndex, primeSearchIndexLocal } = await import("@/lib/search/search-index");
  const { searchEntities } = await import("@/lib/search/query");
  await ensureSearchIndex();
  await primeSearchIndexLocal();

  const found = async (query: string) => (await searchEntities(query)).map((h) => [h.kind, h.id]);
  expect(await found("lemon")).toEqual([["note", "n1"], ["day", "d1"]]);
  expect(await found("kind:journal lemon")).toEqual([["day", "d1"]]);
  expect((await searchEntities("planted"))[0]).toMatchObject({ title: "Mon, Mar 3, 2025", dateKey: "2025-03-03" });
  expect(await found("mon")).toEqual([]); // not every Monday

  await sqlite.execute("UPDATE blocks SET content = ? WHERE id = 'd1-b'", [text("")]);
  await sqlite.execute("UPDATE pages SET updated_at = '2026-01-02' WHERE id = 'd1'");
  await primeSearchIndexLocal();
  expect(await found("planted")).toEqual([]);
}, 20_000); // Loading the index module is slow when the machine is busy.
