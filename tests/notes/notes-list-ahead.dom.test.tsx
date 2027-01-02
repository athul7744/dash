/// <reference types="vitest/globals" />

/**
 * The first visit to the list of notes.
 *
 * What was read ahead is found by the text of the query and its parameters, so a
 * query changed in one place only would bring the empty page back without an error.
 */

import React, { act } from "react";
import { createRoot } from "react-dom/client";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const pages = [{ id: "b", title: "B" }, { id: "a", title: "A" }];
const getAll = vi.fn(async (sql: string, _params?: unknown[]): Promise<unknown[]> => (sql.includes("entity_tags") ? [{ entity_id: "a", tag_id: "t" }] : pages));

vi.mock("@/lib/powersync/db", () => ({ db: { getAll: (sql: string, params?: unknown[]) => getAll(sql, params) } }));
// The screen's own reads never come back here.
vi.mock("@powersync/react", () => ({ useQuery: () => ({ data: [], isLoading: true }) }));

import { clearRememberedQueries, rememberedQueryCount, useCachedQuery } from "@/hooks/use-cached-query";
import { useEntityTagsState } from "@/hooks/use-entity-tags";
import { useFolders } from "@/hooks/use-folders";
import { useLockedNote } from "@/hooks/use-locked-note";
import { noteTagsQuery, preloadNote, preloadNotesList, RECENT_PAGE_SIZE, useAllNotePages, useFavoriteNotePages, useRecentNotePages } from "@/hooks/use-notes";
import { useAllTags } from "@/hooks/use-tags";

function waiting(): string[] {
  let result: string[] = [];
  function Probe() {
    const all = useAllNotePages();
    const reads = {
      all,
      recent: useRecentNotePages(RECENT_PAGE_SIZE),
      favorites: useFavoriteNotePages(),
      tags: useAllTags(),
      counts: useCachedQuery(noteTagsQuery(null)),
      folders: useFolders(),
      links: useEntityTagsState(all.pages.map((page) => page.id)),
    };
    result = Object.entries(reads).filter(([, read]) => read.isLoading).map(([name]) => name);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  act(() => root.render(<Probe />));
  act(() => root.unmount());
  return result;
}

beforeEach(clearRememberedQueries);

it("has all it draws on its first frame", async () => {
  expect(waiting()).toEqual(["all", "recent", "favorites", "tags", "counts", "folders", "links"]);
  await preloadNotesList();
  expect(waiting()).toEqual([]);
});

it("knows whether a note is locked on the note's first frame", async () => {
  await preloadNote("a");
  let isLoading = true;
  function Probe() {
    isLoading = useLockedNote("a").isLoading;
    return null;
  }
  const root = createRoot(document.createElement("div"));
  act(() => root.render(<Probe />));
  expect(isLoading).toBe(false);
  act(() => root.unmount());
});

it("remembers nothing before there are notes, so an empty list isn't shown while a sync brings them", async () => {
  getAll.mockResolvedValueOnce([]);
  await preloadNotesList();
  expect(rememberedQueryCount()).toBe(0);
});
