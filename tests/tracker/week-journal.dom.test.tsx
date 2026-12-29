/// <reference types="vitest/globals" />

/** The tracker's journal for the week. */

import { act, render, screen } from "@testing-library/react";

vi.mock("@/components/journal/DailyJournalEntry", () => ({ DailyJournalEntry: ({ placeholder, waiting }: { placeholder: string; waiting: boolean }) => <p data-waiting={waiting}>{placeholder}</p> }));
vi.mock("@/hooks/use-highlights", () => ({ useHighlightsForDays: () => new Map() }));
vi.mock("@/hooks/use-tags", () => ({ useAllTags: () => ({ tags: [] }) }));
vi.mock("@/lib/highlights/highlights", () => ({ summarizeDayHighlights: () => ({ tagIds: [] }) }));
vi.mock("@/hooks/use-journal", async () => {
  const { format } = await import("date-fns");
  return { journalDayKey: (d: Date) => format(d, "yyyy-MM-dd"), useJournalEntryDays: () => new Set(["2026-01-05"]) };
});
vi.mock("@/hooks/use-current-user-id", () => ({ useCurrentUserId: () => "user-1" }));
vi.mock("@/hooks/use-links", () => ({ useLinkedTargets: () => new Set() }));
vi.mock("@/lib/notes/system-pages", () => ({ systemPageId: (...parts: string[]) => parts.join(":") }));

import { WeekJournalDiary } from "@/components/journal/WeekJournalDiary";

const margins: object[] = [];
const waiting = (box: HTMLElement) => [...box.querySelectorAll("[data-waiting]")].map((day) => day.getAttribute("data-waiting") === "true");

beforeEach(() => {
  margins.length = 0;
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 0, 7, 12)); // a Wednesday
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private readonly seen: (entries: { isIntersecting: boolean }[]) => void, options: object) { margins.push(options); }
    observe() { this.seen([{ isIntersecting: true }]); }
    unobserve() {}
    disconnect() {}
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("gives each day so far its date, in the journal's own colour, and marks the written one", () => {
  const { container } = render(<WeekJournalDiary weekStart={new Date(2026, 0, 5)} />);
  act(() => {});
  const dates = screen.getAllByRole("link");
  expect(dates.map((a) => [a.getAttribute("href"), a.textContent])).toEqual([["/day/2026-01-05", "Mon5"], ["/day/2026-01-06", "Tue6"], ["/day/2026-01-07", "Wed7"]]);
  expect(container.querySelector(".journal-surface")!.getAttribute("data-app")).toBe("journal");
  const dots = [...container.querySelectorAll("[data-slot=entry-dot]")].map((dot) => dot.className.includes("bg-amber-500"));
  expect(dots).toEqual([true, false, false]);
  expect(screen.getByText("How did today go?")).toBeTruthy();
});

it("builds one day's editor at a time, starting over with another week", () => {
  const { container, rerender } = render(<WeekJournalDiary weekStart={new Date(2026, 0, 5)} />);
  expect(waiting(container)).toEqual([true, true, true]);
  act(() => vi.advanceTimersByTime(50));
  expect(waiting(container)).toEqual([false, true, true]);
  for (let i = 0; i < 2; i++) act(() => vi.advanceTimersByTime(50));
  expect(waiting(container)).toEqual([false, false, false]);

  rerender(<WeekJournalDiary weekStart={new Date(2025, 11, 29)} />);
  expect(waiting(container)).toEqual(Array(7).fill(true));
});

it("starts before the diary is in view, though the tracker scrolls inside itself", () => {
  render(<WeekJournalDiary weekStart={new Date(2026, 0, 5)} />);
  expect(margins[0]).toEqual({ rootMargin: "900px 0px", scrollMargin: "900px 0px" });
});
