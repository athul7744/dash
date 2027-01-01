import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Bookmark } from "@/lib/bookmarks/bookmarks";
import type { Quote } from "@/lib/quotes/quotes";

/** The quotes and bookmarks pages: the hero over the list, and the cards. */

const h = vi.hoisted(() => ({
  quotes: [] as Quote[],
  bookmarks: [] as Bookmark[],
  usedTagIds: new Set<string>(),
  createQuote: vi.fn(async () => "q-new"),
  createBookmark: vi.fn(async () => "b-new"),
  markRead: vi.fn(async () => {}),
  toggleFavorite: vi.fn(async () => {}),
  updateBookmark: vi.fn(async () => {}),
  pageArgs: [] as { tagIds: string[]; search: string }[],
}));

vi.mock("@/lib/powersync/db", () => ({ db: { execute: vi.fn(), getAll: vi.fn(async () => []) } }));
vi.mock("@/lib/shared/auth", async (load) => ({ ...(await load<object>()), getCurrentUserId: async () => "u1" }));
vi.mock("@powersync/react", () => ({ useQuery: () => ({ data: [], isLoading: false }), usePowerSync: () => ({}) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/quotes",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/AppHeader", () => ({
  AppHeader: ({ mainAction, phoneTitle }: { mainAction: { label: string; onClick: () => void }; phoneTitle?: string }) => (
    <header data-phone-title={phoneTitle}><button onClick={mainAction.onClick}>{mainAction.label}</button></header>
  ),
  PhoneTitleRow: ({ app }: { app: { name: string } }) => <div data-testid="phone-title">{app.name}</div>,
}));
vi.mock("@/hooks/use-quotes", () => ({
  useQuotes: () => ({ quotes: h.quotes, isLoading: false }),
  useQuotesPage: (limit: number) => ({ quotes: h.quotes.slice(0, limit), total: h.quotes.length, isLoading: false }),
}));
vi.mock("@/hooks/use-bookmarks", () => ({
  useBookmarks: () => ({ bookmarks: h.bookmarks, isLoading: false }),
  useBookmarksPage: (args: { limit: number; tagIds: string[]; search: string; orderBy: string }) => {
    h.pageArgs.push(args);
    const found = h.bookmarks.filter((b) => b.title.toLowerCase().includes(args.search.toLowerCase()) && (args.tagIds.length === 0 || b.id === "b1"));
    return { bookmarks: found.slice(0, args.limit), total: found.length, isLoading: false };
  },
  useBookmarkFacets: () => ({ total: h.bookmarks.length, usedTagIds: h.usedTagIds }),
  useBookmarkSearch: () => ({ results: [], isLoading: false }),
}));
vi.mock("@/hooks/use-search-index", () => ({ useSearchIndexReady: () => false }));
vi.mock("@/hooks/use-tags", () => ({ useAllTags: () => ({ tags: [{ id: "t1", name: "AI", color: "rose" }], isLoading: false }) }));
vi.mock("@/hooks/use-entity-tags", async (load) => ({ ...(await load<object>()), useEntityTags: () => new Map([["b1", ["t1"]]]) }));
vi.mock("@/hooks/use-entity-image", () => ({ useEntityImages: () => new Map() }));
vi.mock("@/components/links/LinkedFrom", () => ({ LinkedFrom: () => null }));
vi.mock("@/components/events/EventLogNow", () => ({ EventLogNow: () => null, EventComposeDialog: () => null }));
vi.mock("@/components/links/RefField", () => ({ RefField: ({ value, ariaLabel, className }: { value: string; ariaLabel?: string; className?: string }) => <input aria-label={ariaLabel} value={value} className={className} readOnly /> }));
vi.mock("@/lib/quotes/quotes", async (load) => ({ ...(await load<object>()), createQuote: h.createQuote }));
vi.mock("@/lib/bookmarks/bookmarks", async (load) => ({ ...(await load<object>()), createBookmark: h.createBookmark, markRead: h.markRead, toggleFavorite: h.toggleFavorite, updateBookmark: h.updateBookmark }));
vi.mock("@/lib/bookmarks/fetch-metadata", async (load) => ({ ...(await load<object>()), refreshBookmarkTitle: vi.fn(async () => {}) }));

import BookmarksPage from "@/app/bookmarks/page";
import { buildBookmarkOrderBy } from "@/lib/bookmarks/sort";
import QuotesPage from "@/app/quotes/page";
import { ToastProvider } from "@/components/toast/ToastProvider";

const quote = (id: string, text: string, extra: Partial<Quote> = {}): Quote => ({ id, text, author: "", link: "", favorite: false, sortRank: id, ...extra });
const bookmark = (id: string, title: string, extra: Partial<Bookmark> = {}): Bookmark => ({
  id, title, url: `https://${id}.example/page`, note: "", favorite: false, unread: true, addedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(), sortRank: id, ...extra,
});

const show = (page: React.ReactElement) => render(<ToastProvider>{page}</ToastProvider>);
const hero = (id: string) => within(document.getElementById(id)!);

beforeEach(() => {
  h.quotes = [];
  h.bookmarks = [];
  h.usedTagIds = new Set();
  h.pageArgs.length = 0;
  vi.clearAllMocks();
  localStorage.clear();
});

describe("the quotes page", () => {
  it("opens on the quote of the day, with the title row inside the panel", () => {
    h.quotes = [quote("q1", "Only one", { author: "Ann", link: "https://www.source.example/x" })];
    show(<QuotesPage />);
    const day = hero("quote-of-the-day");
    expect(day.getByRole("heading", { name: "Quote of the day" })).toBeTruthy();
    expect(day.getByText("Only one")).toBeTruthy();
    expect(day.getByRole("link", { name: "source.example" }).getAttribute("href")).toContain("source.example/x");
    // Nothing else to show.
    expect(day.queryByRole("button", { name: "Show another" })).toBeNull();

    const panel = document.getElementById("quote-of-the-day")!.closest("[data-app='quotes']")!;
    expect(within(panel as HTMLElement).getByTestId("phone-title")).toBeTruthy();
    expect(document.querySelector("header")!.dataset.phoneTitle).toBe("none");
    expect(screen.getByRole("heading", { name: /All quotes/ })).toBeTruthy();
  });

  it("shows another quote on request", () => {
    h.quotes = [quote("q1", "First"), quote("q2", "Second")];
    show(<QuotesPage />);
    const shown = () => document.querySelector("#quote-of-the-day blockquote")!.textContent;
    const before = shown();
    fireEvent.click(hero("quote-of-the-day").getByRole("button", { name: "Show another" }));
    expect(shown()).not.toBe(before);
  });

  it("deals its cards across the columns in order", () => {
    h.quotes = Array.from({ length: 5 }, (_, n) => quote(`q${n}`, `Quote ${n}`));
    show(<QuotesPage />);
    const cards = [...document.querySelectorAll<HTMLElement>("[style*='--of-three']")];
    expect(cards.map((el) => [/Quote \d/.exec(el.innerHTML)?.[0], el.style.getPropertyValue("--of-three")]))
      .toEqual([["Quote 0", "1"], ["Quote 1", "2"], ["Quote 2", "3"], ["Quote 3", "1"], ["Quote 4", "2"]]);
  });

  it("keeps the title in the bar and offers a first quote when there are none", () => {
    show(<QuotesPage />);
    expect(document.querySelector("header")!.dataset.phoneTitle).toBe("bar");
    expect(document.getElementById("quote-of-the-day")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add your first quote" }));
    expect(screen.getByRole("dialog", { name: "New quote" })).toBeTruthy();
  });

  it("writes a new quote only once it is saved, and closes", async () => {
    show(<QuotesPage />);
    fireEvent.click(screen.getByRole("button", { name: "New quote" }));
    const dialog = within(screen.getByRole("dialog", { name: "New quote" }));
    // One kind of thing, so no choice of type.
    expect(dialog.queryByText("Bookmark")).toBeNull();
    const save = dialog.getByRole("button", { name: "Save" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(h.createQuote).not.toHaveBeenCalled();

    fireEvent.change(dialog.getByRole("textbox", { name: "Quote" }), { target: { value: "Stay" } });
    await act(async () => { fireEvent.click(save); });
    expect(h.createQuote).toHaveBeenCalledWith(expect.objectContaining({ text: "Stay" }));
    expect(screen.getByText("Quote added")).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "New quote" })).toBeNull());
  });

  it("sets a short quote larger than a long one", () => {
    // A link counts as its label, not as the id behind it.
    const linked = "See [[this|note:3f2504e0-4f89-41d3-9a0c-0305e82c3301]] and [[that|note:3f2504e0-4f89-41d3-9a0c-0305e82c3302]]";
    h.quotes = [quote("q1", "Short"), quote("q2", "word ".repeat(60)), quote("q3", linked)];
    show(<QuotesPage />);
    const [short, long, withLinks] = screen.getAllByLabelText("Quote text").map((field) => field.className);
    expect(short).not.toBe(long);
    expect(withLinks).toBe(short);
  });
});

describe("the bookmarks page", () => {
  it("opens on a bookmark to revisit, which opens its own page", () => {
    h.bookmarks = [bookmark("b1", "Only one", { note: "Read [[this|note:3f2504e0-4f89-41d3-9a0c-0305e82c3301]] twice" })];
    show(<BookmarksPage />);
    const panel = hero("revisit-bookmark");
    for (const name of ["Only one", "Open"]) {
      const link = panel.getByRole("link", { name });
      expect([link.getAttribute("href"), link.getAttribute("target")]).toEqual(["https://b1.example/page", "_blank"]);
    }
    expect(panel.getByText("b1.example, saved 3d ago")).toBeTruthy();
    expect(panel.getByText(/Read .* twice/).textContent).not.toContain("[[");
    expect(panel.queryByRole("button", { name: "Another" })).toBeNull();
    expect(document.querySelector("header")!.dataset.phoneTitle).toBe("none");
  });

  it("searches as you type and turns into an add field for a link", async () => {
    h.bookmarks = [bookmark("b1", "Cats"), bookmark("b2", "Dogs")];
    h.usedTagIds = new Set(["t1"]);
    show(<BookmarksPage />);
    const field = screen.getByRole("textbox", { name: "Search or paste a link" }) as HTMLInputElement;
    const cards = () => screen.getAllByRole("textbox", { name: "Bookmark title" }).map((el) => (el as HTMLTextAreaElement).value);
    expect(cards()).toEqual(["Cats", "Dogs"]);

    const tagFilter = () => screen.queryByRole("button", { name: "Filter by tag" });
    expect(tagFilter()).not.toBeNull();

    fireEvent.change(field, { target: { value: "dog" } });
    // The ones filtered away fade out first.
    await waitFor(() => expect(cards()).toEqual(["Dogs"]));
    fireEvent.change(field, { target: { value: "nothing" } });
    expect(screen.getByText("No bookmarks match.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(cards()).toEqual(["Cats", "Dogs"]);

    fireEvent.change(field, { target: { value: "https://new.example" } });
    expect(tagFilter()).toBeNull();
    // A link isn't a search term, so the list stays.
    expect(cards()).toEqual(["Cats", "Dogs"]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Add" })); });
    expect(h.createBookmark).toHaveBeenCalledWith({ url: "https://new.example" });
    expect(field.value).toBe("");
  });

  it("sorts as picked in the menu, turns that around, and remembers it", async () => {
    h.bookmarks = [bookmark("b1", "Cats"), bookmark("b2", "Dogs")];
    const { unmount } = show(<BookmarksPage />);
    fireEvent.click(screen.getByRole("button", { name: "Sort: Date added, newest first" }));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /Read or unread/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Sort: Read or unread, unread first" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Reverse/ }));
    expect(h.pageArgs.at(-1)).toMatchObject({ orderBy: buildBookmarkOrderBy("unread", true) });
    unmount();
    show(<BookmarksPage />);
    expect(screen.getByRole("button", { name: "Sort: Read or unread, read first" })).toBeTruthy();
    localStorage.removeItem("bookmarks-sort");
  });

  it("deals its cards across the columns in order, each as many rows as it is tall", () => {
    const boxes = new Map<Element, () => void>();
    vi.stubGlobal("ResizeObserver", class {
      constructor(private readonly report: (entries: object[]) => void) {}
      observe(el: Element) { boxes.set(el, () => this.report([{ borderBoxSize: [{ blockSize: 99.4 }] }])); }
      unobserve() {}
      disconnect() {}
    });
    h.bookmarks = Array.from({ length: 5 }, (_, n) => bookmark(`b${n}`, `Dog ${n}`));
    show(<BookmarksPage />);
    const cards = [...document.querySelectorAll<HTMLElement>("[data-place]")];
    const all = (name: string) => cards.map((el) => el.style.getPropertyValue(name));
    expect(cards.map((el) => el.dataset.place)).toEqual(["b0", "b1", "b2", "b3", "b4"]);
    expect(all("--of-two")).toEqual(["1", "2", "1", "2", "1"]);
    expect(all("--of-three")).toEqual(["1", "2", "3", "1", "2"]);
    boxes.get(cards[0])!();
    expect(cards[0].style.getPropertyValue("--rows")).toBe("100");
    vi.unstubAllGlobals();
  });

  it("counts what a search or a tag filter leaves, and says so", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    h.bookmarks = [bookmark("b1", "Cats"), bookmark("b2", "Dogs"), bookmark("b3", "Dog food")];
    h.usedTagIds = new Set(["t1"]);
    show(<BookmarksPage />);
    const heading = () => screen.getByRole("heading", { name: /bookmarks$/ }).parentElement!.textContent;
    expect(heading()).toBe("All bookmarks3");

    fireEvent.change(screen.getByRole("textbox", { name: "Search or paste a link" }), { target: { value: "dog" } });
    expect(heading()).toBe("Matching bookmarks2");
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(heading()).toBe("All bookmarks3");

    fireEvent.click(screen.getByRole("button", { name: "Filter by tag" }));
    fireEvent.click(await screen.findByRole("option", { name: /^AI/ }));
    await waitFor(() => expect(heading()).toBe("Matching bookmarks1"));
  });

  it("is as it was on coming back from an article, and afresh when opened from a menu", async () => {
    const field = () => (screen.getByRole("textbox", { name: "Search or paste a link" }) as HTMLInputElement).value;
    h.bookmarks = Array.from({ length: 40 }, (_, n) => bookmark(`b${n}`, `Dog ${n}`));
    // Cards below a 300 heading, 100 tall once their tags are in.
    let height = 100;
    let resized = () => {};
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
      return this.dataset.place ? 300 + Number(this.dataset.place.slice(1)) * height : 0;
    });
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(() => height);
    vi.stubGlobal("ResizeObserver", class { constructor(run: () => void) { resized = run; } observe() {} unobserve() {} disconnect() {} });
    const page = <main><BookmarksPage /></main>;
    const history = { currentEntry: { key: "list" } };
    vi.stubGlobal("navigation", history);
    const first = show(page);
    fireEvent.change(screen.getByRole("textbox", { name: "Search or paste a link" }), { target: { value: "dog" } });
    document.querySelector("main")!.scrollTop = 1250;
    first.unmount();

    // Back: the same words, and card 9, which was at -50, at -50 again, also once the tags arrive.
    height = 70;
    const second = show(page);
    expect(field()).toBe("dog");
    await waitFor(() => expect(document.querySelector("main")!.scrollTop).toBe(980));
    height = 100;
    resized();
    expect(document.querySelector("main")!.scrollTop).toBe(1250);
    second.unmount();

    // From the menu, which makes a new place in the history.
    history.currentEntry = { key: "again" };

    show(page);
    expect(field()).toBe("");
    expect(document.querySelector("main")!.scrollTop).toBe(0);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("adds from its button without leaving an empty one behind", async () => {
    show(<BookmarksPage />);
    fireEvent.click(screen.getByRole("button", { name: "New bookmark" }));
    const dialog = within(screen.getByRole("dialog", { name: "New bookmark" }));
    fireEvent.click(dialog.getByRole("button", { name: "Close" }));
    expect(h.createBookmark).not.toHaveBeenCalled();
  });

  it("shows a note's line only when there is one", () => {
    h.bookmarks = [bookmark("b1", "Cats"), bookmark("b2", "Dogs", { note: "Read" })];
    show(<BookmarksPage />);
    expect(screen.getAllByRole("textbox", { name: "Bookmark note" })).toHaveLength(1);
  });

  it("flips a card between read and unread", () => {
    h.bookmarks = [bookmark("b1", "Cats")];
    show(<BookmarksPage />);
    fireEvent.click(screen.getByRole("button", { name: "Mark as read" }));
    expect(h.markRead).toHaveBeenCalledWith("b1", true);
  });

  it("keeps a title to one line, however it was pasted", () => {
    h.bookmarks = [bookmark("b1", "Cats")];
    show(<BookmarksPage />);
    const title = screen.getByRole("textbox", { name: "Bookmark title" }) as HTMLTextAreaElement;
    fireEvent.change(title, { target: { value: "Cats\n  and dogs" } });
    expect(title.value).toBe("Cats and dogs");
  });

  const layout = (name: string) => within(screen.getByRole("group", { name: "Bookmarks layout" })).getByRole("button", { name });

  it.each(["List", "Tiles"])("shows %s as links that open the page, and remembers it", (name) => {
    h.bookmarks = [bookmark("b1", "Cats"), bookmark("b2", "", { unread: false })];
    const first = show(<BookmarksPage />);
    expect(layout("Cards").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(layout(name));
    first.unmount();
    show(<BookmarksPage />);
    expect(layout(name).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("textbox", { name: "Bookmark title" })).toBeNull();

    const items = screen.getAllByRole("article").map((el) => within(el));
    expect(items[0].getByRole("link", { name: /Cats/ }).getAttribute("href")).toBe("https://b1.example/page");
    // With no title it goes by its site.
    expect(items[1].getByRole("link", { name: /b2\.example/ })).toBeTruthy();
    fireEvent.click(items[0].getByRole("button", { name: "Mark as read" }));
    expect(h.markRead).toHaveBeenCalledWith("b1", true);
  });

  it("edits and stars from a small view's menu", async () => {
    h.bookmarks = [bookmark("b1", "Cats", { note: "Read" })];
    show(<BookmarksPage />);
    fireEvent.click(layout("List"));
    const menu = async (item: string) => {
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "More actions" })); });
      await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: item })); });
    };
    await menu("Star");
    expect(h.toggleFavorite).toHaveBeenCalledWith("b1");
    await menu("Edit");
    const dialog = within(screen.getByRole("dialog", { name: "Edit bookmark" }));
    expect((dialog.getByRole("textbox", { name: "Bookmark title" }) as HTMLTextAreaElement).value).toBe("Cats");
    expect(dialog.getByRole("textbox", { name: "Bookmark note" })).toBeTruthy();
  });

  it("keeps the last words typed when the card goes away before they save", () => {
    h.bookmarks = [bookmark("b1", "Cats")];
    const { unmount } = show(<BookmarksPage />);
    fireEvent.change(screen.getByRole("textbox", { name: "Bookmark title" }), { target: { value: "Dogs" } });
    expect(h.updateBookmark).not.toHaveBeenCalled();
    unmount();
    expect(h.updateBookmark).toHaveBeenCalledTimes(1);
    expect(h.updateBookmark).toHaveBeenCalledWith("b1", expect.objectContaining({ title: "Dogs" }));
  });

  it("offers only the field when there is nothing saved", () => {
    show(<BookmarksPage />);
    expect(document.getElementById("revisit-bookmark")).toBeNull();
    expect(screen.getByText(/No bookmarks yet/)).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Search or paste a link" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Filter by tag" })).toBeNull();
  });
});
