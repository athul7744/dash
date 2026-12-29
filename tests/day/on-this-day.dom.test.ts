import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { openTestDatabase } from "../tags/sqlite.helpers";

const store = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof openTestDatabase>, highlights: [] as unknown[] }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/hooks/use-cached-query", async () => {
  const { useMemo } = await import("react");
  return {
    useCachedQuery: (sql: string, params: unknown[] = []) => {
      const key = JSON.stringify(params);
      return { data: useMemo(() => store.db.all(sql, JSON.parse(key)), [sql, key]), isLoading: false };
    },
  };
});
vi.mock("@/hooks/use-highlights", () => ({ useHighlights: () => ({ events: store.highlights, isLoading: false }) }));

import { useOnThisDay } from "@/hooks/use-on-this-day";
import { createNoteDocumentFromText } from "@/lib/notes/notes-content";

const text = (value: string) => JSON.stringify(createNoteDocumentFromText(value));

it("finds the journal, mood and highlights of the date in earlier years", () => {
  const db = (store.db = openTestDatabase());
  const journal = (day: string, ...blocks: string[]) => {
    db.insert("pages", { id: day, title: "Journal", properties: JSON.stringify({ kind: "journal", key: day }) });
    blocks.forEach((block, i) => db.insert("blocks", { id: `${day}-${i}`, page_id: day, content: text(block), sort_rank: String(i) }));
  };
  journal("2025-12-26", "Rain with [[Asha|note:0f0f0f0f-0000-4000-8000-000000000000]].", "Then sun.");
  journal("2023-12-26"); // linked to, never written on
  journal("2022-12-26", "");
  journal("2025-12-25", "The day before.");
  journal("2026-12-26", "Today.");
  journal("2027-12-26", "Later.");
  db.insert("moods", { id: "m5", label: "Great", color: "blue", value: 5 });
  db.insert("daily_ratings", { id: "r1", rating_date: "2024-12-26", score: 5 });
  db.insert("daily_ratings", { id: "r2", rating_date: "2026-12-26", score: 5 });
  store.highlights = [{ id: "h1", at: "2019-12-26", title: "Moved house" }, { id: "h2", at: "2019-12-27", title: "No" }, { id: "h3", at: "2026-12-26", title: "No" }];

  const { result } = renderHook(() => useOnThisDay("2026-12-26"));
  expect(result.current.days.map((d) => [d.year, d.journal, d.mood?.label ?? null, d.highlights.map((h) => h.title)])).toEqual([
    ["2025", "Rain with Asha. Then sun.", null, []],
    ["2024", "", "Great", []],
    ["2019", "", null, ["Moved house"]],
  ]);
});
