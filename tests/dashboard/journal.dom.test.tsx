import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/journal/DailyJournalEntry", () => ({
  DailyJournalEntry: ({ hasEntry, placeholder }: { hasEntry: boolean; placeholder: string }) => (
    <div data-testid="entry">{`${hasEntry} ${placeholder}`}</div>
  ),
}));
vi.mock("@/hooks/use-highlights", () => ({ useHighlightsForDays: () => new Map([["2026-01-06", [{ title: "Trip", tagIds: [] }]]]) }));
vi.mock("@/hooks/use-tags", () => ({ useAllTags: () => ({ tags: [] }) }));
vi.mock("@/lib/highlights/highlights", () => ({ summarizeDayHighlights: () => ({ tagIds: [] }) }));
vi.mock("@/hooks/use-journal", async () => {
  const { format } = await import("date-fns");
  return { journalDayKey: (d: Date) => format(d, "yyyy-MM-dd"), useJournalEntryDays: () => new Set(["2026-01-05"]) };
});
vi.mock("@/hooks/use-current-user-id", () => ({ useCurrentUserId: () => "user-1" }));
vi.mock("@/hooks/use-links", () => ({ useLinkedTargets: () => new Set() }));
vi.mock("@/lib/notes/system-pages", () => ({ systemPageId: (...parts: string[]) => parts.join(":") }));

import { DashboardJournal } from "@/components/dashboard/DashboardJournal";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 0, 7, 12)); // a Wednesday
  render(<DashboardJournal />);
});
afterEach(() => vi.useRealTimers());

const day = (name: RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;

describe("the journal's week", () => {
  it("opens on today, with the days ahead shut", () => {
    expect(day(/January 7/).getAttribute("aria-pressed")).toBe("true");
    expect(day(/January 8/).disabled).toBe(true);
    expect(screen.getByTestId("entry").textContent).toBe("false How did today go?");
  });

  it("dots written days, names highlights, and opens the day you press", () => {
    expect(day(/January 5/).querySelector("[data-slot=entry-dot]")).toBeTruthy();
    expect(day(/January 6/).querySelector("[data-slot=entry-dot]")).toBeNull();
    expect(day(/January 6/).getAttribute("aria-label")).toContain("highlight: Trip");
    fireEvent.click(day(/January 5/));
    expect(day(/January 5/).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("entry").textContent).toBe("true Write about this day…");
  });
});
