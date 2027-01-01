/// <reference types="vitest/globals" />

/** Quotes and bookmarks list the last one added first, so a new one is in view. */

import { renderHook } from "@testing-library/react";

const h = vi.hoisted(() => ({ lists: [] as string[] }));

vi.mock("@powersync/react", () => ({ useQuery: () => ({ data: [], isLoading: false }) }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/hooks/use-current-user-id", () => ({ useCurrentUserId: () => "00000000-0000-4000-8000-000000000001" }));
vi.mock("@/hooks/use-cached-query", () => ({
  useCachedQuery: (sql: string) => {
    if (sql.includes("LIMIT")) h.lists.push(sql);
    return { data: [], isLoading: false };
  },
}));

import { buildBookmarkOrderBy } from "@/lib/bookmarks/sort";
import { useBookmarksPage } from "@/hooks/use-bookmarks";
import { useQuotesPage } from "@/hooks/use-quotes";

beforeEach(() => { h.lists.length = 0; });

it.each<[string, () => unknown]>([
  ["quotes", () => useQuotesPage(20)],
  ["bookmarks", () => useBookmarksPage({ limit: 20, tagIds: [], search: "", orderBy: buildBookmarkOrderBy("added", false) })],
])("lists %s newest first, before the limit cuts the list", (_, hook) => {
  renderHook(hook);
  expect(h.lists).toHaveLength(1);
  expect(h.lists[0]).toMatch(/ORDER BY .*DESC(, id)? LIMIT \?$/);
});
