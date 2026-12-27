/// <reference types="vitest/globals" />

/** The tracker's journal for the week. */

import { act, render, screen } from "@testing-library/react";

vi.mock("@/components/journal/DailyJournalEntry", () => ({ DailyJournalEntry: ({ placeholder }: { placeholder: string }) => <p>{placeholder}</p> }));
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

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 0, 7, 12)); // a Wednesday
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private readonly seen: (entries: { isIntersecting: boolean }[]) => void) {}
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
