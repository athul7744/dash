/// <reference types="vitest/globals" />

/** When a bookmark was added, beside its site. */

import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/lib/powersync/db", () => ({ db: {} }));

import { AddedDate, BookmarkMeta } from "@/components/bookmarks/BookmarkLink";
import type { Bookmark } from "@/lib/bookmarks/bookmarks";

afterEach(cleanup);
const bookmark = (addedAt: string) => ({ id: "b", url: "https://tides.example/week", title: "", note: "", addedAt }) as Bookmark;

it("gives the day it was added, however long ago, and nothing for one with no date", () => {
  const text = (addedAt: string) => render(<AddedDate bookmark={bookmark(addedAt)} />).container.textContent;
  expect(text("2015-03-12T12:00:00.000Z")).toBe("12 Mar 2015");
  expect([text(""), text("odd")]).toEqual(["", ""]);
});

it("marks one whose text is saved, with how long it takes to read", () => {
  const { container, rerender } = render(<BookmarkMeta bookmark={bookmark("")} words={900} />);
  expect(screen.getByRole("img", { name: "Saved offline" })).toBeTruthy();
  expect(container.textContent).toMatch(/^\d+ min, tides\.example$/);
  rerender(<BookmarkMeta bookmark={bookmark("")} />);
  expect(screen.queryByRole("img", { name: "Saved offline" })).toBeNull();
  expect(container.textContent).toBe("tides.example");
});
