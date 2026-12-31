/// <reference types="vitest/globals" />

/** Keeping a page's text with its bookmark, on real SQLite. */
import { openTestDatabase, type TestDatabase } from "../tags/sqlite.helpers";

const h = vi.hoisted(() => ({ db: null as unknown as Record<string, unknown>, page: vi.fn(), found: vi.fn() }));
vi.mock("@/lib/powersync/db", () => ({ get db() { return h.db; } }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "u1" }));
vi.mock("@/lib/web-fetch/client", () => ({ fetchPageHtml: h.page }));
vi.mock("@/lib/bookmarks/extract-article", () => ({ extractArticle: h.found }));

import { articleId, saveArticle, saveArticles, savingArticles } from "@/lib/bookmarks/article";
import { deleteBookmark, parseBookmarkContent, updateBookmark } from "@/lib/bookmarks/bookmarks";

const article = (text: string) => ({ parts: [{ kind: "text", runs: [{ text }] }], byline: "", words: 2 });
let sqlite: TestDatabase;
const saved = () => sqlite.all<{ id: string; content: string; parent_block_id: string }>("SELECT * FROM blocks WHERE type = 'article'");

beforeEach(() => {
  sqlite = openTestDatabase();
  h.db = { ...sqlite, onChangeWithCallback: () => {} };
  for (const id of ["b1", "b2"]) sqlite.insert("blocks", { id, page_id: "p", type: "bookmark", content: JSON.stringify({ url: "https://example.com", title: `Title ${id}` }), updated_at: "2026-01-01" });
  h.page.mockReset().mockResolvedValue({ html: "<p>" });
  h.found.mockReset().mockReturnValue(article("quiet harbour"));
});

it("keeps one article for a bookmark, and marks the bookmark as changed", async () => {
  expect(await saveArticle("b1", "https://example.com")).toBe(2);
  h.found.mockReturnValue(article("new words"));
  await saveArticle("b1", "https://example.com");
  expect(saved()).toMatchObject([{ id: articleId("b1"), parent_block_id: "b1" }]);
  expect(saved()[0].content).toContain("new words");
  expect(sqlite.all<{ updated_at: string }>("SELECT updated_at FROM blocks WHERE id = 'b1'")[0].updated_at > "2026-01-01").toBe(true);
});

it("remembers a page with no article, without losing one saved earlier", async () => {
  h.found.mockReturnValue(null);
  expect(await saveArticle("b1", "x")).toBe(0);
  expect(JSON.parse(saved()[0].content).words).toBe(0);
  h.found.mockReturnValue(article("quiet harbour"));
  await saveArticle("b1", "x");
  h.found.mockReturnValue(null);
  await saveArticle("b1", "x");
  expect(saved()[0].content).toContain("quiet harbour");
});

it("keeps nothing when the page didn't answer, or its bookmark is gone", async () => {
  h.page.mockResolvedValueOnce(null);
  expect(await saveArticle("b1", "x")).toBeNull();
  await saveArticle("gone", "x");
  expect(saved()).toEqual([]);
});

it("saves many, counts the ones that failed, and stops when told", async () => {
  const seen: unknown[] = [];
  const off = savingArticles.subscribe(() => seen.push(savingArticles.current()?.done));
  h.page.mockImplementation(async (url: string) => (url === "bad" ? null : { html: "" }));
  expect(await saveArticles([{ id: "b1", url: "ok" }, { id: "b2", url: "bad" }])).toBe(1);
  expect(seen).toEqual([0, 1, 2, undefined]);
  off();

  h.page.mockClear().mockImplementation(async () => { savingArticles.stop(); return null; });
  await saveArticles(Array.from({ length: 9 }, () => ({ id: "b1", url: "ok" })));
  expect(h.page.mock.calls.length).toBeLessThanOrEqual(3);
  expect(savingArticles.current()).toBeNull();
});

it("goes with its bookmark when that is deleted for good", async () => {
  await saveArticle("b1", "x");
  await saveArticle("b2", "x");
  await deleteBookmark("b1");
  expect(saved().map((row) => row.parent_block_id)).toEqual(["b2"]);
});

it("is found by its words under its bookmark, once saved", async () => {
  const { ensureSearchIndex, primeSearchIndexLocal } = await import("@/lib/search/search-index");
  const { searchEntities } = await import("@/lib/search/query");
  sqlite.insert("pages", { id: "p", title: "Bookmarks", properties: '{"kind":"bookmark"}', updated_at: "2026-01-01" });
  await saveArticle("b1", "x");
  await ensureSearchIndex();
  await primeSearchIndexLocal();
  h.found.mockReturnValue(article("copper kettle"));
  await new Promise((done) => setTimeout(done, 5));
  await saveArticle("b2", "x");
  await primeSearchIndexLocal();
  const hits = async (words: string) => (await searchEntities(words)).map((hit) => `${hit.kind}:${hit.id}`);
  expect([await hits("harbour"), await hits("kettle")]).toEqual([["bookmark:b1"], ["bookmark:b2"]]);
}, 15_000);

it("carries when a bookmark was sorted through later edits, and can take it back", async () => {
  const content = () => parseBookmarkContent(sqlite.all<{ content: string }>("SELECT content FROM blocks WHERE id = 'b1'")[0].content);
  await updateBookmark("b1", { sortedAt: "2026-12-31", unread: false });
  await updateBookmark("b1", { title: "New" });
  expect(content()).toMatchObject({ sortedAt: "2026-12-31", unread: false, title: "New" });
  await updateBookmark("b1", { sortedAt: undefined, unread: true });
  expect(content()).toMatchObject({ unread: true });
  expect(content()).not.toHaveProperty("sortedAt");
});
