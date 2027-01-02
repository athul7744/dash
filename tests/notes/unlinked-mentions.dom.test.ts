import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** "Mentioned, not linked" on real SQLite, with the search index and without it. */

import { openTestDatabase, type TestDatabase } from "../tags/sqlite.helpers";

const store = vi.hoisted(() => ({ db: null as unknown as TestDatabase, ready: true }));
vi.mock("@/lib/powersync/db", () => ({
  get db() {
    return store.db;
  },
}));
vi.mock("@powersync/react", () => ({ useQuery: (sql: string, params: unknown[]) => ({ data: store.db.all(sql, params) }) }));
vi.mock("@/hooks/use-search-index", () => ({ useSearchIndexReady: () => store.ready }));

import { useUnlinkedMentions } from "@/hooks/use-unlinked-mentions";
import { ensureSearchIndex, primeSearchIndexLocal } from "@/lib/search/search-index";

const p = (...content: object[]) => ({ type: "paragraph", content });
const text = (value: string, marks?: object[]) => ({ type: "text", text: value, ...(marks ? { marks } : {}) });
const body = (...content: object[]) => JSON.stringify({ type: "doc", content });
function add(page: string, id: string, content: string, over: { properties?: string; deleted_at?: string } = {}) {
  if (store.db.all("SELECT 1 FROM pages WHERE id = ?", [page]).length === 0) {
    store.db.insert("pages", { id: page, title: page, properties: over.properties ?? "{}", updated_at: "2026-01-01", deleted_at: over.deleted_at ?? null });
  }
  store.db.insert("blocks", { id, page_id: page, content, sort_rank: id, updated_at: "2026-01-01" });
}
const found = (title: string) => renderHook(() => useUnlinkedMentions("own", title)).result.current.map((row) => row.block_id).sort();
/** The same either way. */
const both = (title: string) => {
  store.ready = false;
  const scanned = found(title);
  store.ready = true;
  expect(found(title), title).toEqual(scanned);
  return scanned;
};
const build = async () => {
  await ensureSearchIndex();
  await primeSearchIndexLocal();
};

beforeEach(() => {
  store.db = Object.assign(openTestDatabase(), { onChangeWithCallback: () => {} });
  store.ready = true;
});
afterEach(cleanup);

it("finds the same lines through the index as by reading every block", async () => {
  add("own", "own", body(p(text("harbour plan"))));
  add("a", "a1", body(p(text("See the "), text("HARBOUR  plan", [{ type: "bold" }]), text(", again"))));
  add("a", "a2", body(p(text("the harbour and a plan"))));
  add("b", "b1", body({ type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [p(text("harbour plan"))] }] }] }));
  add("b", "b2", body({ type: "blockquote", attrs: { callout: "tip" }, content: [p(text("C++ (notes), Émile's café and 東京 旅行"))] }));
  add("c", "c1", body({ ...p(text("harbour plan is red")), attrs: { ink: [[8, 12, "text", "red"], [16, 19, "text", "red"]] } }));
  add("d", "d1", body({ type: "codeBlock", content: [text("harbour plan")] }));
  add("gone", "g1", body(p(text("harbour plan"))), { deleted_at: "2026-01-02" });
  add("journal", "j1", body(p(text("harbour plan"))), { properties: '{"kind":"journal"}' });
  add("linked", "l1", body(p(text("harbour plan"))));
  store.db.insert("edges", { id: "e1", source_block_id: "l1", target_id: "own", type: "page_ref" });
  await build();

  expect(both("Harbour plan")).toEqual(["a1", "b1"]);
  expect(both("C++ (notes)")).toEqual(["b2"]);
  expect(both("émile's CAFÉ")).toEqual(["b2"]);
  expect(both("東京 旅行")).toEqual(["b2"]);
  expect(both("harbour")).toEqual(["a1", "a2", "b1", "c1"]);
});

it("finds a mention the index hasn't read yet, and drops one just linked", async () => {
  add("a", "a1", body(p(text("nothing yet"))));
  await build();
  expect(found("Harbour plan")).toEqual([]);
  // It came late, with an older time.
  store.db.all("UPDATE blocks SET content = ? WHERE id = 'a1'", [body(p(text("harbour plan")))]);
  store.db.all("UPDATE pages SET updated_at = '2025-12-31' WHERE id = 'a'");
  expect(found("Harbour plan")).toEqual(["a1"]);
  await primeSearchIndexLocal();
  expect(found("Harbour plan")).toEqual(["a1"]);
  store.db.insert("edges", { id: "e1", source_block_id: "a1", target_id: "own", type: "page_ref" });
  expect(found("Harbour plan")).toEqual([]);
});

it("finds an old mention behind hundreds of newer lines with one of its words", async () => {
  add("a", "a1", body(p(text("the harbour plan"))));
  for (let n = 0; n < 320; n++) add("busy", `n${n}`, body(p(text("harbour again"))));
  store.db.all("UPDATE blocks SET updated_at = '2026-02-01' WHERE page_id = 'busy'");
  await build();
  expect(both("Harbour plan")).toEqual(["a1"]);
});
