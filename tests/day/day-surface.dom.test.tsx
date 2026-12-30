import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  push: vi.fn(),
  path: "/day/2026-12-26",
  highlights: [] as unknown[],
  past: [] as unknown[],
  setCell: vi.fn(),
  deleteHighlight: vi.fn(async () => {}),
  restoreHighlight: vi.fn(async () => {}),
  due: "" as string,
  state: "pending",
  completed: [] as unknown[],
  hours: {} as Record<string, string>,
  loading: false,
}));

vi.mock("@/lib/powersync/db", () => ({ db: { execute: vi.fn(), writeTransaction: vi.fn() } }));
vi.mock("next/navigation", () => ({ usePathname: () => h.path, useRouter: () => ({ push: h.push }) }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => <h1>Day</h1> }));
vi.mock("@/components/journal/DailyJournalEntry", () => ({ DailyJournalEntry: () => <p>entry</p> }));
vi.mock("@/components/dashboard/MoodPicker", () => ({ MoodPicker: ({ dateKey }: { dateKey: string }) => <p>mood of {dateKey}</p> }));
vi.mock("@/components/day/HighlightDialog", () => ({
  HighlightDialog: ({ open, event }: { open: boolean; event: { title: string } | null }) => (open ? <div role="dialog">{event ? event.title : "new"}</div> : null),
}));
vi.mock("@/hooks/use-current-user-id", () => ({ useCurrentUserId: () => "u1" }));
vi.mock("@/hooks/use-day", () => ({
  useDayTasks: () => ({ due: [{ id: "t1", title: "Post the letter", due_date: h.due, state: h.state }], completed: h.completed }),
  useDayOccurrences: () => ({ occurrences: [] }),
  useDayCaptures: () => ({ bookmarks: [], quotes: [], notes: [] }),
}));
vi.mock("@/hooks/use-events", () => ({ useSubjectLabels: () => new Map() }));
vi.mock("@/hooks/use-journal", () => ({ useJournalEntryDays: () => new Set() }));
vi.mock("@/hooks/use-links", () => ({ useLinkedTargets: () => new Set(), useBacklinks: () => [] }));
vi.mock("@/hooks/use-tags", () => ({ useAllTags: () => ({ tags: [{ id: "g1", name: "Family", color: "rose" }], isLoading: false }) }));
vi.mock("@/hooks/use-highlights", () => ({ useDayHighlights: () => ({ highlights: h.highlights, isLoading: false }), useHighlightsForDays: () => new Map() }));
vi.mock("@/lib/highlights/highlights", async (original) => ({
  ...(await original<object>()),
  deleteHighlight: h.deleteHighlight,
  restoreHighlight: h.restoreHighlight,
}));
vi.mock("@/hooks/use-on-this-day", () => ({ useOnThisDay: () => ({ days: h.past, isLoading: false }) }));
vi.mock("@/hooks/use-time-grid", () => ({
  useTimeGrid: () => ({
    data: new Map(Object.entries(h.hours).map(([key, activityName]) => [key, { activityName }])),
    ratings: new Map(),
    activityTypes: [{ id: "a", name: "Work", color: "indigo" }, { id: "b", name: "Sleep", color: "slate" }],
    colorMap: { Work: "indigo", Sleep: "slate" },
    categoryMap: {},
    moods: [],
    isLoading: h.loading,
    setCell: h.setCell,
  }),
}));

import { DaySurface } from "@/components/day/DaySurface";
import { ToastProvider } from "@/components/toast/ToastProvider";

const HIGHLIGHT = { id: "h1", at: "2026-12-26", title: "Moved house", note: "At last", emoji: null, tagIds: ["g1"], sortRank: "a" };
const show = () => render(<ToastProvider><DaySurface /></ToastProvider>);

afterEach(() => vi.useRealTimers());
it("says nothing about the day until all of it is read, but names it at once", () => {
  h.loading = true;
  const view = show();
  expect(screen.getByRole("heading", { name: "Saturday" })).toBeTruthy();
  expect(screen.queryByText(/hours tracked/)).toBeNull();
  expect(view.container.querySelector(".skeleton")).not.toBeNull();
  h.loading = false;
  view.rerender(<ToastProvider><DaySurface /></ToastProvider>);
  expect(screen.getByText("hours tracked")).toBeTruthy();
  expect(view.container.querySelector(".skeleton")).toBeNull();
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2027, 0, 3, 12) });
  vi.clearAllMocks();
  h.path = "/day/2026-12-26";
  h.highlights = [];
  h.due = "2026-12-26T12:00:00";
  h.state = "pending";
  h.completed = [];
  h.hours = {};
  h.loading = false;
});

describe("the day page", () => {
  it("steps a day either way, and jumps back to today", () => {
    show();
    expect(screen.getByRole("heading", { name: "Saturday" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
    expect(h.push.mock.lastCall![0]).toBe("/day/2026-12-25");
    fireEvent.click(screen.getByRole("button", { name: "Next day" }));
    expect(h.push.mock.lastCall![0]).toBe("/day/2026-12-27");
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(h.push.mock.lastCall![0]).toBe("/day/2027-01-03");
  });

  it("opens the calendar from the weekday", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: /^Saturday/ }));
    expect(await screen.findByRole("grid")).toBeTruthy();
  });

  it("heads each section in the accent of its own app", () => {
    show();
    const accent = (name: string) => screen.getByRole("heading", { name }).closest("[data-app]")?.getAttribute("data-app");
    expect([accent("Journal"), accent("The day"), accent("Hours"), accent("Tasks")]).toEqual(["journal", "day", "tracker", "tasks"]);
  });

  it("puts a highlight across the top, opens it, and removes it with a way back, tags included", async () => {
    h.highlights = [HIGHLIGHT];
    show();
    const banner = screen.getByRole("group", { name: "Highlights" });
    expect(within(banner).getByText("At last")).toBeTruthy();
    // The tag is a link, so it can't sit inside the button that opens the editor.
    expect(within(banner).getByRole("link", { name: "Everything tagged Family" }).closest("button")).toBeNull();

    fireEvent.click(within(banner).getByRole("button", { name: "Edit Moved house" }));
    expect(screen.getByRole("dialog").textContent).toBe("Moved house");

    fireEvent.click(within(banner).getByRole("button", { name: "Remove Moved house" }));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(h.restoreHighlight).toHaveBeenCalledWith("h1", expect.objectContaining({ title: "Moved house" }), "a", ["g1"]));
  });

  it("totals the hours and names each activity's share", () => {
    h.hours = { "2026-12-26|08": "Work", "2026-12-26|09": "Work", "2026-12-26|01": "Sleep" };
    show();
    expect(screen.getByText("hours tracked").previousElementSibling?.textContent).toBe("3");
    const legend = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(legend).toEqual(expect.arrayContaining(["Work2h", "Sleep1h"]));
  });

  it("reddens a due label only once the task is late", () => {
    const { unmount } = show();
    expect(screen.getByText("Overdue").className).toContain("text-red");
    unmount();
    h.due = "2027-01-06T12:00:00";
    show();
    expect(screen.getByText("In 3 days").className).toBe("");
  });

  it("shows a finished task once and never as overdue", () => {
    h.state = "completed";
    const { unmount } = show();
    expect(screen.getByText("done")).toBeTruthy();
    expect(screen.queryByText("Overdue")).toBeNull();
    unmount();
    h.completed = [{ id: "t1", title: "Post the letter" }];
    show();
    expect(screen.getAllByText("Post the letter")).toHaveLength(1);
  });

  it("paints with the brush that is picked up", () => {
    show();
    const cell = screen.getByRole("button", { name: "10:00, empty" });
    fireEvent.click(cell);
    expect(h.setCell).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Work" }));
    fireEvent.click(cell);
    expect(h.setCell).toHaveBeenCalledWith(expect.any(Date), 10, undefined, "Work");
  });
});

it("shows the same date in earlier years, and only when there is something", () => {
  const view = show();
  expect(screen.queryByText("On this day")).toBeNull();
  h.past = [{ dateKey: "2024-12-26", year: "2024", journal: "Snow at last.", mood: { id: "m", label: "Great", color: "blue", value: 5 }, highlights: [HIGHLIGHT] }];
  view.rerender(<ToastProvider><DaySurface /></ToastProvider>);
  h.past = [];
  const row = screen.getByRole("link", { name: /2024/ });
  expect(row.getAttribute("href")).toBe("/day/2024-12-26");
  expect(row.textContent).toBe("2024GreatMoved houseSnow at last.");
});
