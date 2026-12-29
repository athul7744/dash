import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ push: vi.fn(), capture: vi.fn(), search: vi.fn(async () => [] as unknown[]), ready: false }));

const TASKS = [
  { id: "t1", title: "Renew insurance", state: "pending", due_date: "2020-01-01" },
  { id: "t2", title: "Call the bank", state: "pending", due_date: null },
];
const NOTES = [{ id: "n1", title: "Bank holidays", summary: "Where to go", emoji: null }];

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }), usePathname: () => "/" }));
vi.mock("@powersync/react", () => ({ useQuery: () => ({ data: TASKS }) }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/lib/notes/notes", () => ({ systemPageKey: vi.fn() }));
vi.mock("@/lib/search/query", () => ({ searchEntities: mocks.search }));
vi.mock("@/hooks/use-search-index", () => ({ useSearchIndexReady: () => mocks.ready }));
vi.mock("@/hooks/use-entity-tags", () => ({ useEntitiesByTag: (id: string | null) => (id ? [{ entity_id: "t2" }] : []) }));
vi.mock("@/hooks/use-tags", () => ({ useAllTags: () => ({ tags: [{ id: "g1", name: "Money", color: "green" }] }) }));
vi.mock("@/hooks/use-notes", () => ({ useAllNotePagesWithPreview: () => ({ pages: NOTES }) }));
vi.mock("@/hooks/use-bookmarks", () => ({ useBookmarks: () => ({ bookmarks: [] }) }));
vi.mock("@/hooks/use-quotes", () => ({ useQuotes: () => ({ quotes: [] }) }));
vi.mock("@/hooks/use-events", () => ({ useEvents: () => ({ events: [] }) }));
vi.mock("@/hooks/use-journal", () => ({
  useJournalEntries: (enabled: boolean) => (enabled ? [{ id: "j1", dateKey: "2025-03-04", label: "Tue, Mar 4, 2025", text: "Planted the lemon tree" }] : []),
}));
vi.mock("@/components/notes/page/ui", () => ({ PageIcon: () => null }));
vi.mock("@/components/notes/page/useNotesPageDerivedState", () => ({
  useNotesPageDerivedState: ({ pageSearchQuery }: { pageSearchQuery: string }) => ({
    allNormalizedPages: NOTES,
    filteredSearchPages: NOTES.filter((n) => n.title.toLowerCase().includes(pageSearchQuery.trim().toLowerCase())),
  }),
}));
vi.mock("@/components/capture/CaptureProvider", () => ({ useCapture: () => mocks.capture }));
vi.mock("@/components/command/EntityPopup", () => ({
  EntityPopup: ({ item }: { item: { id: string } | null }) => (item ? <div data-testid="popup">{item.id}</div> : null),
}));

import { CommandPaletteProvider } from "@/components/command/CommandPaletteProvider";

Element.prototype.scrollIntoView = vi.fn();

const input = () => screen.getByRole("combobox") as HTMLInputElement;
const type = (value: string) => fireEvent.change(input(), { target: { value } });
const pill = (name: string) => within(screen.getByRole("group", { name: "Only show" })).getByRole("button", { name });
const options = () => screen.queryAllByRole("option").map((o) => o.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.ready = false;
  render(<CommandPaletteProvider>page</CommandPaletteProvider>);
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
});

describe("the search screen", () => {
  it("lists every place, and goes there", () => {
    expect(options()).toEqual(expect.arrayContaining(["Graph", "Year", "Tags", "Trash", "Today", "New task"]));
    fireEvent.click(screen.getByRole("option", { name: "Tags" }));
    expect(mocks.push).toHaveBeenCalledWith("/tags");
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("browses one app when its pill is on, and stops when it is pressed again", () => {
    fireEvent.click(pill("Tasks"));
    expect(pill("Tasks").getAttribute("aria-pressed")).toBe("true");
    expect(options()).toEqual(["Renew insuranceOverdue", "Call the bank"]);
    fireEvent.click(pill("Tasks"));
    expect(pill("Tasks").getAttribute("aria-pressed")).toBe("false");
    expect(options()).toContain("Graph");
  });

  it("holds the pill's filter while searching, before the index is built", () => {
    type("bank");
    expect(options()).toEqual(["Call the bank", "Bank holidaysWhere to go"]);
    fireEvent.click(pill("Notes"));
    expect(options()).toEqual(["Bank holidaysWhere to go"]);
    expect(input().value).toBe("bank");
  });

  it("lights the pill for a typed kind: token, and Backspace at the start clears it", () => {
    type("kind:task ");
    expect(pill("Tasks").getAttribute("aria-pressed")).toBe("true");
    expect(input().value).toBe("");
    input().setSelectionRange(0, 0);
    fireEvent.keyDown(input(), { key: "Backspace" });
    expect(pill("Tasks").getAttribute("aria-pressed")).toBe("false");
  });

  it("completes a tag, filters by it, and combines it with a pill", () => {
    type("tag:mo");
    fireEvent.click(screen.getByRole("option", { name: /Money/ }));
    expect(options()).toEqual(["Call the bank"]);
    fireEvent.click(pill("Notes"));
    expect(options()).toEqual([]);
    fireEvent.click(screen.getByTitle(/Filtering to tag Money/));
    expect(options()).toEqual(["Bank holidaysWhere to go"]);
  });

  it("opens a task over the page and a note as its page", () => {
    type("bank");
    fireEvent.click(screen.getByRole("option", { name: /Call the bank/ }));
    expect(screen.getByTestId("popup").textContent).toBe("t2");
  });

  it("finds a journal entry by its words, and opens its day", () => {
    type("lemon");
    expect(options()).toEqual(["Tue, Mar 4, 2025Planted the lemon tree"]);
    type("");
    fireEvent.click(pill("Journal"));
    fireEvent.click(screen.getByRole("option", { name: /lemon/ }));
    expect(mocks.push).toHaveBeenCalledWith("/day/2025-03-04");
  });

  it("shows a journal entry the index found", async () => {
    vi.useFakeTimers();
    mocks.ready = true;
    mocks.search.mockResolvedValue([{ kind: "day", id: "j2", title: "Wed, Mar 5, 2025", snippet: "Watered it", dateKey: "2025-03-05" }]);
    type("water");
    await act(async () => vi.advanceTimersByTimeAsync(200));
    vi.useRealTimers();
    fireEvent.click(screen.getByRole("option", { name: /Watered it/ }));
    expect(mocks.push).toHaveBeenCalledWith("/day/2025-03-05");
    mocks.search.mockResolvedValue([]);
  });

  it("says so when nothing matches", () => {
    type("zzzz");
    expect(screen.getByText("Nothing matches. Try fewer letters.")).toBeTruthy();
  });

  it("runs capture", () => {
    fireEvent.click(screen.getByRole("option", { name: /Quick capture/ }));
    expect(mocks.capture).toHaveBeenCalledTimes(1);
  });

  it("runs the highlighted row on Enter", async () => {
    type("trash");
    await act(async () => {});
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(mocks.push).toHaveBeenCalledWith("/trash");
  });

  it("moves the highlight with the arrows, and back to the top on new text", () => {
    const lit = () => screen.getAllByRole("option").find((o) => o.getAttribute("aria-selected") === "true")?.textContent;
    type("ba");
    expect(lit()).toBe("Call the bank");
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    expect(lit()).toBe("Bank holidaysWhere to go");
    type("ban");
    expect(lit()).toBe("Call the bank");
  });
});
