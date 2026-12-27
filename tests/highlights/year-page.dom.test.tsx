import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ replace: vi.fn(), query: "", years: [] as unknown[], loadingTags: false }));

vi.mock("@/lib/powersync/db", () => ({ db: { execute: vi.fn(), writeTransaction: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/year",
  useRouter: () => ({ replace: h.replace }),
  useSearchParams: () => new URLSearchParams(h.query),
}));
vi.mock("@/components/AppHeader", () => ({
  AppHeader: ({ actions, mainAction }: { actions: React.ReactNode; mainAction: { label: string; onClick: () => void } }) => (
    <header>
      {actions}
      <button onClick={mainAction.onClick}>{mainAction.label}</button>
    </header>
  ),
}));
vi.mock("@/components/day/HighlightDialog", () => ({
  HighlightDialog: ({ open, event }: { open: boolean; event: { title: string } | null }) => (open ? <div role="dialog">{event ? event.title : "new"}</div> : null),
}));
vi.mock("@/hooks/use-tags", () => ({ useAllTags: () => ({ tags: [{ id: "g1", name: "Family", color: "rose" }], isLoading: h.loadingTags }) }));
vi.mock("@/hooks/use-highlights", () => ({ useHighlightsByYear: () => ({ years: h.years, isLoading: false }) }));

import YearPage from "@/app/year/page";

const highlight = (id: string, at: string, title: string, tagIds: string[] = []) => ({ id, at, title, note: "", emoji: null, tagIds, sortRank: "a" });
const YEARS = [
  { year: 2026, events: [highlight("a", "2026-03-14", "Moved house", ["g1"]), highlight("b", "2026-03-20", "Got a dog"), highlight("c", "2026-06-02", "Swam the bay")] },
  { year: 2024, events: [highlight("d", "2024-01-05", "First snow")] },
];

beforeEach(() => {
  vi.clearAllMocks();
  h.query = "";
  h.years = YEARS;
  h.loadingTags = false;
  Element.prototype.scrollIntoView = vi.fn();
});

describe("the year page", () => {
  it("waits for the tags, which make a highlight taller", () => {
    h.loadingTags = true;
    const view = render(<YearPage />);
    expect(screen.queryByText("Moved house")).toBeNull();
    h.loadingTags = false;
    view.rerender(<YearPage />);
    expect(screen.getByText("Moved house")).toBeTruthy();
  });

  it("groups a year's highlights under their months, and counts them", () => {
    render(<YearPage />);
    const year = screen.getByRole("region", { name: "2026" });
    expect(within(year).getAllByRole("heading", { level: 3 }).map((el) => el.textContent)).toEqual(["March", "June"]);
    expect(within(year).getByText("Three days worth keeping")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "2024" })).getByText("One day worth keeping")).toBeTruthy();
  });

  it("opens a highlight for editing, with its tag still a link of its own", () => {
    render(<YearPage />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Moved house" }));
    expect(screen.getByRole("dialog").textContent).toBe("Moved house");
    expect(screen.getByRole("link", { name: "Everything tagged Family" }).closest("button")).toBeNull();
  });

  it("steps to the years that have something, and stops at the ends", () => {
    render(<YearPage />);
    const newest = within(screen.getByRole("region", { name: "2026" }));
    expect(newest.getByRole<HTMLButtonElement>("button", { name: "Later year" }).disabled).toBe(true);
    fireEvent.click(newest.getByRole("button", { name: "Earlier year" }));
    expect(h.replace).toHaveBeenCalledWith("/year?year=2024", { scroll: false });
  });

  it("sends tags to their own page", () => {
    render(<YearPage />);
    expect(screen.getByRole("link", { name: "Manage tags" }).getAttribute("href")).toBe("/tags");
  });

  it("offers the first highlight when there are none", () => {
    h.years = [];
    render(<YearPage />);
    expect(screen.getByText(/No highlights yet/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Mark today" })[1]);
    expect(screen.getByRole("dialog").textContent).toBe("new");
  });
});
