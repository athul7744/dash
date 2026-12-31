import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { openTestDatabase, type TestDatabase } from "../tags/sqlite.helpers";

/** A quote taken from a bookmark's article, linked to it. On real SQLite. */
const h = vi.hoisted(() => ({ db: null as unknown as TestDatabase, open: vi.fn() }));
vi.mock("@/lib/powersync/db", () => ({ get db() { return h.db; } }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "u1" }));
vi.mock("@/hooks/use-cached-query", () => ({ useCachedQuery: (sql: string, params: unknown[] = []) => ({ data: h.db.all(sql, params), isLoading: false }) }));
vi.mock("@/hooks/use-trash-action", () => ({ useTrashAction: () => vi.fn() }));
vi.mock("@/components/links/EntityRefNode", async (load) => ({ ...(await load<object>()), dispatchOpenEntity: h.open }));
vi.mock("@/components/events/EventLogNow", () => ({ EventLogNow: () => null }));
vi.mock("@/components/links/RefField", () => ({
  RefField: ({ value, onChange, onBlur }: { value: string; onChange: (value: string) => void; onBlur: () => void }) => <input aria-label="Quote text" value={value} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />,
}));

import { QuoteCard } from "@/components/quotes/QuoteCard";
import { createQuote, deleteQuote, parseQuoteContent } from "@/lib/quotes/quotes";

const BOOKMARK = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const NOTE = "3f2504e0-4f89-41d3-9a0c-0305e82c3302";
const targets = () => h.db.all<{ target_id: string }>("SELECT target_id FROM edges ORDER BY target_id").map((edge) => edge.target_id);
const card = (id: string) => <QuoteCard quote={{ id, sortRank: "a", ...parseQuoteContent(h.db.all<{ content: string }>("SELECT content FROM blocks WHERE id = ?", [id])[0].content) }} />;

beforeEach(() => {
  h.db = openTestDatabase();
  h.open.mockReset();
  h.db.insert("blocks", { id: BOOKMARK, type: "bookmark", content: JSON.stringify({ url: "https://example.com", title: "On kettles" }) });
});

it("links to its bookmark, names it and opens it", async () => {
  const id = await createQuote({ text: "It sings", bookmarkId: BOOKMARK });
  expect(targets()).toEqual([BOOKMARK]);
  render(card(id));
  fireEvent.click(screen.getByRole("button", { name: "From On kettles" }));
  expect(h.open).toHaveBeenCalledWith("bookmark", BOOKMARK);
});

it("keeps that link when its words change, beside the ones in the words", async () => {
  const id = await createQuote({ text: "It sings", bookmarkId: BOOKMARK });
  render(card(id));
  const field = screen.getByRole("textbox", { name: "Quote text" });
  await act(async () => {
    fireEvent.change(field, { target: { value: `See [[this|note:${NOTE}]]` } });
    fireEvent.blur(field);
  });
  await waitFor(() => expect(targets()).toEqual([BOOKMARK, NOTE]));
  expect(parseQuoteContent(h.db.all<{ content: string }>("SELECT content FROM blocks WHERE id = ?", [id])[0].content).bookmarkId).toBe(BOOKMARK);
});

it("says nothing once the bookmark is deleted, and unlinks when the quote is", async () => {
  const id = await createQuote({ text: "It sings", bookmarkId: BOOKMARK });
  await h.db.execute("UPDATE blocks SET deleted_at = '2026-12-31' WHERE id = ?", [BOOKMARK]);
  render(card(id));
  expect(screen.queryByRole("button", { name: /^From/ })).toBeNull();
  await deleteQuote(id);
  expect(targets()).toEqual([]);
});
