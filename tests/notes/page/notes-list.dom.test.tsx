/// <reference types="vitest/globals" />

/** The list of notes: its tags with their counts, and what is left when one is chosen. */

import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { NotesOverviewSkeleton } from "@/components/notes/NotesPageSkeleton";
import { NotesListBar } from "@/components/notes/page/NotesListBar";
import { NotesOverview } from "@/components/notes/page/NotesOverview";
import type { NormalizedNotePage } from "@/components/notes/page/types";

vi.mock("@/lib/powersync/db", () => ({ db: {} }));
const image = vi.hoisted(() => ({ url: null as string | null, isMissing: false }));
vi.mock("@/hooks/use-image-source", () => ({ useImageSource: () => image }));

const TAGS = [
  { id: "t-walks", name: "walks", color: "green" },
  { id: "t-books", name: "books", color: "blue" },
  { id: "t-unused", name: "unused", color: "red" },
];

function note(id: string, tagIds: string[], favorite = false): NormalizedNotePage {
  return {
    id,
    user_id: "u1",
    title: `Note ${id}`,
    properties: JSON.stringify({ favorite }),
    created_at: null,
    updated_at: "2026-07-18T00:00:00.000Z",
    deleted_at: null,
    summary: null,
    emoji: null,
    bannerAttachmentId: null,
    bannerAlign: 50,
    tags: tagIds.map((tagId) => ({ ...TAGS.find((tag) => tag.id === tagId)!, key: tagId })),
  } as NormalizedNotePage;
}

const FAVORITES = [note("fav", ["t-walks"], true)];
const RECENT = [note("one", ["t-walks", "t-books"]), note("two", ["t-walks"]), note("three", [])];
// What the queries give: each tag's count, and both lists narrowed to the chosen one.
const COUNTS = [{ ...TAGS[0], count: 3 }, { ...TAGS[1], count: 1 }];
const having = (pages: NormalizedNotePage[], tagId: string | null) => pages.filter((page) => !tagId || page.tags.some((tag) => tag.id === tagId));

it("draws neither group until both are read", () => {
  const list = (isLoading: boolean) => (
    <NotesOverview favoritePages={[]} recentPages={RECENT} selectedTag={null} isLoading={isLoading} recentHasMore={false} onLoadMoreRecent={() => {}} onSelectPage={() => {}} onToggleFavorite={() => {}} />
  );
  const { rerender } = render(list(true));
  expect(screen.queryByText("Note one")).toBeNull();
  rerender(list(false));
  // In place at once: no fade or slide of their own.
  const card = screen.getByText("Note one");
  for (let el: HTMLElement | null = card; el; el = el.parentElement) expect(el.style.opacity || "1").toBe("1");
});

function List({ recentHasMore = false, onLoadMore = () => {} }: { recentHasMore?: boolean; onLoadMore?: () => void }) {
  const [tagId, setTagId] = useState<string | null>(null);
  const [ref] = useState(() => ({ current: null }));
  return (
    <>
      <NotesListBar searchTriggerRef={ref} isSearchOpen={false} onOpenSearch={() => {}} tags={COUNTS} selectedTagId={tagId} onSelectTag={setTagId} />
      <NotesOverview
        favoritePages={having(FAVORITES, tagId)}
        recentPages={having(RECENT, tagId)}
        selectedTag={COUNTS.find((tag) => tag.id === tagId) ?? null}
        isLoading={false}
        recentHasMore={recentHasMore}
        onLoadMoreRecent={onLoadMore}
        onSelectPage={() => {}}
        onToggleFavorite={() => {}}
      />
    </>
  );
}

const strip = () => screen.getByRole("group", { name: "Filter by tag" });
const tagNames = () => within(strip()).getAllByRole("button").map((button) => button.textContent);
const notes = () => screen.getAllByRole("link", { name: /^Open Note/ }).map((link) => link.getAttribute("aria-label")!.slice("Open Note ".length));

beforeEach(() => localStorage.setItem("notes-overview-view", "rows"));
afterEach(cleanup);

describe("the tag strip", () => {
  it("lists the tags in use, most used first, with true counts", () => {
    render(<List />);
    expect(tagNames()).toEqual(["walks3", "books1"]);
    expect(within(strip()).getByRole("link", { name: "All tags" }).getAttribute("href")).toBe("/tags");
  });

  it("narrows both groups to a tag, hides an empty one, and lets go again", async () => {
    render(<List />);
    expect(notes()).toEqual(["fav", "one", "two", "three"]);

    fireEvent.click(within(strip()).getByRole("button", { name: /walks/ }));
    // A card that leaves fades out first.
    await waitFor(() => expect(notes()).toEqual(["fav", "one", "two"]));

    fireEvent.click(within(strip()).getByRole("button", { name: /books/ }));
    await waitFor(() => expect(notes()).toEqual(["one"]));
    expect(screen.queryByRole("button", { name: /Favorites/ })).toBeNull();
    // The chosen tag leads the strip.
    expect(tagNames()[0]).toBe("books1");

    fireEvent.click(within(strip()).getByRole("button", { name: /books/ }));
    await waitFor(() => expect(notes()).toHaveLength(4));
  });

  it("loads more while there are more, and says how many have the tag in all", () => {
    const onLoadMore = vi.fn();
    // Everything is in view, so whatever waits for the end of the list hears at once.
    vi.stubGlobal("IntersectionObserver", class {
      constructor(private callback: (entries: object[]) => void) {}
      observe(target: Element) { this.callback([{ isIntersecting: true, target }]); }
      unobserve() {}
      disconnect() {}
    });
    render(<List recentHasMore onLoadMore={onLoadMore} />);
    expect(onLoadMore).toHaveBeenCalled();
    fireEvent.click(within(strip()).getByRole("button", { name: /walks/ }));
    // Three have it, and one of them is under Favorites.
    expect(screen.getByRole("button", { name: /Recently opened/ }).textContent).toBe("Recently opened2");
    vi.unstubAllGlobals();
  });

  it("says so when no note has the tag", () => {
    render(<NotesOverview favoritePages={[]} recentPages={[]} selectedTag={{ count: 0 }} isLoading={false} recentHasMore={false} onLoadMoreRecent={() => {}} onSelectPage={() => {}} onToggleFavorite={() => {}} />);
    expect(screen.getByText("No note has this tag.")).toBeTruthy();
  });
});

describe("the layout switch", () => {
  it("sits on the first group's heading, once", () => {
    const { container } = render(<List />);
    const switches = () => screen.getAllByRole("group", { name: "Overview layout" });
    expect(switches()).toHaveLength(1);
    expect(container.querySelector("section")!.contains(switches()[0])).toBe(true);
    // With no favorites showing, the next group has it.
    fireEvent.click(within(strip()).getByRole("button", { name: /books/ }));
    expect(switches()).toHaveLength(1);
    expect(switches()[0].closest("section")!.textContent).toContain("Recently opened");
  });

  it("has placeholders in the layout the list was left in", () => {
    localStorage.setItem("notes-overview-view", "spine");
    const { container, unmount } = render(<NotesOverviewSkeleton />);
    expect(container.querySelector(".grid")).toBeNull();
    unmount();
    localStorage.setItem("notes-overview-view", "gallery");
    expect(render(<NotesOverviewSkeleton />).container.querySelector(".grid")).not.toBeNull();
  });

  it("holds a banner's place while it loads, and gives it up only when the file is gone", () => {
    localStorage.setItem("notes-overview-view", "gallery");
    const page = { ...note("sea", [], true), bannerAttachmentId: "b1" };
    const view = () => (
      <NotesOverview favoritePages={[page]} recentPages={[]} selectedTag={null} isLoading={false} recentHasMore={false} onLoadMoreRecent={() => {}} onSelectPage={() => {}} onToggleFavorite={() => {}} />
    );
    const { container, rerender } = render(view());
    expect(container.querySelector("[data-slot=banner-space]")).not.toBeNull();
    image.isMissing = true;
    rerender(view());
    expect(container.querySelector("[data-slot=banner-space]")).toBeNull();
    image.isMissing = false;
  });

  it("changes the layout and remembers it", () => {
    render(<List />);
    fireEvent.click(screen.getByRole("button", { name: "Timeline" }));
    expect(localStorage.getItem("notes-overview-view")).toBe("spine");
    expect(screen.getByRole("button", { name: "Timeline" }).getAttribute("aria-pressed")).toBe("true");
  });
});
