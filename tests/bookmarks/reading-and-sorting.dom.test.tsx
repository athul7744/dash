import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Article } from "@/lib/bookmarks/article";
import type { Bookmark } from "@/lib/bookmarks/bookmarks";

/** Reading a bookmark's saved text, and sorting bookmarks one at a time. */

const h = vi.hoisted(() => ({
  bookmarks: [] as Bookmark[],
  tags: new Map<string, string[]>(),
  article: { article: null as Article | null, status: "ready", retry: vi.fn() },
  row: true,
  back: vi.fn(),
  markRead: vi.fn(async () => {}),
  update: vi.fn(async (..._args: unknown[]) => {}),
  setTags: vi.fn(async () => {}),
  createQuote: vi.fn(async () => "q1"),
  drop: vi.fn(async () => {}),
  restore: vi.fn(async () => {}),
}));

vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("next/navigation", () => ({ usePathname: () => "/read/b1", useRouter: () => ({ back: h.back, push: h.back }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/hooks/use-article", () => ({ useArticle: () => h.article }));
vi.mock("@/hooks/use-cached-query", () => ({
  useCachedQuery: () => ({ data: h.row && h.bookmarks[0] ? [{ id: "b1", content: JSON.stringify(h.bookmarks[0]), sort_rank: "a" }] : [], isLoading: false }),
}));
vi.mock("@/hooks/use-bookmarks", async (load) => ({ ...(await load<object>()), useBookmarks: () => ({ bookmarks: h.bookmarks, isLoading: false }) }));
vi.mock("@/hooks/use-entity-tags", () => ({ useEntityTags: () => h.tags, useEntityTagsState: () => ({ tagIds: h.tags, isLoading: false }) }));
vi.mock("@/hooks/use-entity-image", () => ({ useEntityImages: () => new Map() }));
vi.mock("@/hooks/use-tags", () => ({ useAllTags: () => ({ tags: [{ id: "t1", name: "To check", color: "rose" }], isLoading: false }) }));
vi.mock("@/components/tags/TagFilterButton", () => ({ TagFilterButton: ({ onChange }: { onChange: (ids: string[]) => void }) => <button onClick={() => onChange(["t1"])}>pick tag</button> }));
vi.mock("@/lib/bookmarks/bookmarks", async (load) => ({ ...(await load<object>()), markRead: h.markRead, updateBookmark: h.update, setTags: h.setTags }));
vi.mock("@/lib/quotes/quotes", () => ({ createQuote: h.createQuote, deleteQuote: vi.fn() }));
vi.mock("@/lib/shared/trash", () => ({ softDeleteEntity: h.drop, restoreEntity: h.restore }));

import { ReaderSurface } from "@/components/bookmarks/ReaderSurface";
import { SortSurface } from "@/components/bookmarks/SortSurface";
import { ToastProvider } from "@/components/toast/ToastProvider";

const bookmark = (id: string, title: string, extra: Partial<Bookmark> = {}): Bookmark => ({ id, title, url: `https://www.example.com/${id}`, note: "", favorite: false, unread: true, addedAt: "2026-01-01", sortRank: id, ...extra });
const show = (screenful: React.ReactNode) => render(<ToastProvider>{screenful}</ToastProvider>);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  h.row = true;
  h.tags = new Map();
  h.article = {
    status: "ready",
    retry: vi.fn(),
    article: {
      byline: "By Ada Byron",
      words: 660,
      parts: [
        { kind: "heading", runs: [{ text: "How it starts" }] },
        { kind: "text", runs: [{ text: "The kettle " }, { text: "sings", href: "https://example.com/song" }] },
        { kind: "picture", src: "http://example.com/cat.png", alt: "A cat" },
      ],
    },
  };
});

describe("reading", () => {
  beforeEach(() => { h.bookmarks = [bookmark("b1", "On kettles")]; });

  it("shows the saved text with where it is from, how long it takes and who wrote it", () => {
    show(<ReaderSurface />);
    expect(screen.getByText("3 min, example.com, by Ada Byron")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "How it starts" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "sings" }).getAttribute("href")).toBe("https://example.com/song");
    const picture = screen.getByRole("img", { name: "A cat" });
    expect(picture.getAttribute("src")).toBe("https://example.com/cat.png");
    fireEvent.error(picture);
    expect(screen.queryByRole("img", { name: "A cat" })).toBeNull();
  });

  it("marks it read at the end and goes back", () => {
    show(<ReaderSurface />);
    fireEvent.click(screen.getByRole("button", { name: "Mark as read" }));
    expect(h.markRead).toHaveBeenCalledWith("b1", true);
    expect(h.back).toHaveBeenCalled();
  });

  it("keeps selected words as a quote, and nothing selected outside the text", async () => {
    show(<ReaderSurface />);
    const select = (node: Node) => act(() => {
      document.getSelection()!.selectAllChildren(node);
      document.dispatchEvent(new Event("selectionchange"));
    });
    select(screen.getByRole("heading", { name: "On kettles" }));
    expect(screen.queryByRole("button", { name: "Save as quote" })).toBeNull();
    select(screen.getByRole("heading", { name: "How it starts" }));
    // The tap itself clears the selection first.
    act(() => { document.getSelection()!.removeAllRanges(); document.dispatchEvent(new Event("selectionchange")); });
    fireEvent.click(screen.getByRole("button", { name: "Save as quote" }));
    expect(h.createQuote).toHaveBeenCalledWith({ text: "How it starts", author: "By Ada Byron", link: "https://www.example.com/b1", bookmarkId: "b1" });
    expect(await screen.findByText("Quote saved")).toBeTruthy();
  });

  it.each([["none", /found no article/], ["unreached", /didn’t answer/]])("says why there is no text (%s) and can try again", (status, words) => {
    h.article = { ...h.article, status, article: null };
    show(<ReaderSurface />);
    expect(screen.getByText(words)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(h.article.retry).toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Open site" })).toBeTruthy();
  });

  it("says so when the bookmark is gone", () => {
    h.row = false;
    show(<ReaderSurface />);
    expect(screen.getByText(/not here any more/)).toBeTruthy();
  });
});

describe("sorting", () => {
  const card = () => screen.queryByRole("article")?.getAttribute("aria-label");
  const press = async (name: string) => {
    const before = card();
    fireEvent.click(screen.getByRole("button", { name }));
    await waitFor(() => expect(card()).not.toBe(before));
  };
  beforeEach(() => {
    h.bookmarks = [bookmark("b1", "Oldest"), bookmark("b2", "Read", { unread: false }), bookmark("b3", "Sorted", { sortedAt: "2026-12-30" }), bookmark("b4", "Middle"), bookmark("b5", "Newest")];
  });

  it("goes through the unread ones it hasn't asked about, newest first", async () => {
    show(<SortSurface />);
    expect(screen.getByText("3 unread")).toBeTruthy();
    expect(card()).toBe("Newest");
    await press("Keep");
    expect(h.update).toHaveBeenCalledWith("b5", { sortedAt: expect.any(String) });
    await press("Mark as read");
    expect(h.update).toHaveBeenLastCalledWith("b4", { sortedAt: expect.any(String), unread: false });
    await press("Drop");
    expect(h.drop).toHaveBeenCalledWith("bookmark", "b1");
    expect(screen.getByText("That’s all of them.")).toBeTruthy();
  });

  it("takes choices back one by one, the last first", async () => {
    show(<SortSurface />);
    await press("Mark as read");
    await press("Drop");
    await press("Undo");
    expect(h.restore).toHaveBeenCalledWith("bookmark", "b4");
    expect(card()).toBe("Middle");
    await press("Undo");
    expect(h.update).toHaveBeenLastCalledWith("b5", { sortedAt: undefined, unread: true });
    expect(card()).toBe("Newest");
    expect((screen.getByRole("button", { name: "Undo" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("goes with a swipe far enough, and comes back from a short one", async () => {
    show(<SortSurface />);
    const frame = () => act(() => new Promise((done) => setTimeout(done, 40)));
    const swipe = async (dx: number) => {
      const pointer = (x: number) => ({ pointerId: 1, isPrimary: true, pointerType: "touch", button: 0, buttons: 1, clientX: x, clientY: 300, pageX: x, pageY: 300 });
      fireEvent.pointerDown(screen.getByRole("article"), pointer(150));
      for (const part of [0.3, 0.6, 1, 1]) {
        fireEvent.pointerMove(window, pointer(150 + dx * part));
        await frame();
        await frame();
      }
      fireEvent.pointerUp(window, pointer(150 + dx));
      await frame();
    };
    await swipe(40);
    expect([card(), h.update.mock.calls.length]).toEqual(["Newest", 0]);
    await swipe(200);
    await waitFor(() => expect(card()).toBe("Middle"));
    expect(h.update).toHaveBeenCalledWith("b5", { sortedAt: expect.any(String) });
    await swipe(-200);
    await waitFor(() => expect(card()).toBe("Oldest"));
    expect(h.drop).toHaveBeenCalledWith("bookmark", "b4");
  });

  it("opens a card in Dash when it has text, else at its site", () => {
    const { unmount } = show(<SortSurface />);
    expect(screen.getByRole("link", { name: "Newest" }).getAttribute("href")).toBe("/read/b5");
    unmount();
    h.article = { ...h.article, status: "none", article: null };
    show(<SortSurface />);
    expect(screen.getByRole("link", { name: "Newest" }).getAttribute("href")).toBe("https://www.example.com/b5");
  });

  it("answers to the arrow keys", async () => {
    show(<SortSurface />);
    fireEvent.keyDown(document.body, { key: "ArrowLeft" });
    await waitFor(() => expect(h.drop).toHaveBeenCalledWith("bookmark", "b5"));
    await waitFor(() => expect(card()).toBe("Middle"));
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    await waitFor(() => expect(h.update).toHaveBeenCalledWith("b4", { sortedAt: expect.any(String) }));
  });

  it("sorts one tag, read ones too, and takes the tag off only when asked", async () => {
    h.tags = new Map([["b2", ["t1", "t2"]], ["b1", ["t1"]]]);
    show(<SortSurface />);
    fireEvent.click(screen.getByRole("button", { name: "pick tag" }));
    expect(screen.getByText("2 in To check")).toBeTruthy();
    expect(card()).toBe("Read");
    fireEvent.click(screen.getByRole("switch"));
    await press("Keep");
    expect(h.setTags).toHaveBeenCalledWith("b2", ["t2"]);
    fireEvent.click(screen.getByRole("switch"));
    await press("Keep");
    expect(h.setTags).toHaveBeenCalledTimes(1);
    await press("Undo");
    await press("Undo");
    expect(h.update).toHaveBeenLastCalledWith("b2", { sortedAt: undefined, unread: false, tags: ["t1", "t2"] });
  });
});
