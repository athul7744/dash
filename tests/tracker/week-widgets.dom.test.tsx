import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { ActivityBreakdown } from "@/components/tracker/widgets/ActivityBreakdown";
import { DailyStacks } from "@/components/tracker/widgets/DailyStacks";
import { MoodSummary } from "@/components/tracker/widgets/MoodSummary";
import { ProductivityRatio } from "@/components/tracker/widgets/ProductivityRatio";
import { SleepStats } from "@/components/tracker/widgets/SleepStats";
import type { WidgetProps } from "@/components/tracker/widgets/types";
import type { Mood } from "@/lib/tracker/moods";

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});
afterEach(cleanup);

const WEEK = [21, 22, 23, 24, 25, 26, 27].map((day) => new Date(2026, 8, day));
const NEXT = WEEK.map((day) => new Date(2026, 8, day.getDate() + 7));
const MOODS = [{ id: "1", label: "Low", value: 1, color: "red" }, { id: "2", label: "Good", value: 5, color: "teal" }] as unknown as Mood[];

/** Hours by day of the month, as names from midnight on. */
function week(hours: Record<number, string[]>, over: Partial<WidgetProps> = {}): WidgetProps {
  return {
    days: WEEK,
    data: new Map(Object.entries(hours).flatMap(([day, names]) => names.map((activityName, hour) => [`2026-09-${day}|${String(hour).padStart(2, "0")}`, { activityName }] as const))),
    colorMap: {},
    categoryMap: { Sleep: "sleep", Work: "productive", Scroll: "rest" },
    moods: MOODS,
    ...over,
  };
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("the week's cards", () => {
  it("keeps a picked activity's hours current, and lets it go when it is gone", () => {
    const { container, rerender } = render(<ActivityBreakdown {...week({ 21: ["Work", "Work", "Scroll"] })} />);
    fireEvent.click(container.querySelector("path[fill]")!);
    expect(container.textContent).toContain("2hWork");
    rerender(<ActivityBreakdown {...week({ 21: ["Work", "Work", "Work", "Scroll"] })} />);
    expect(container.textContent).toContain("3hWork");
    rerender(<ActivityBreakdown {...week({ 21: ["Scroll"] })} />);
    expect(container.textContent).toContain("1htotal");
  });

  it("names the picked day, and closes its list on a press", () => {
    const { container } = render(<DailyStacks {...week({ 22: ["Work", "Work"], 23: ["Scroll"] })} />);
    press("Tue: 2h tracked");
    expect(container.textContent).toContain("Tue2h");
    fireEvent.click(screen.getByText("Work"));
    expect(container.textContent).not.toContain("Tue2h");
  });

  it("doesn't stay dim when hiding sleep leaves the picked day with nothing", () => {
    const { container } = render(<DailyStacks {...week({ 22: ["Sleep"], 23: ["Scroll"] })} />);
    press("Tue: 1h tracked");
    expect(container.querySelector(".opacity-15")).not.toBeNull();
    press("Hide sleep");
    expect(container.querySelector(".opacity-15")).toBeNull();
  });

  it("goes back to the average when the picked night is taken off", () => {
    const { container, rerender } = render(<SleepStats {...week({ 21: ["Sleep"], 22: ["Sleep", "Sleep", "Sleep"] })} />);
    press("Mon: 1h of sleep");
    expect(container.textContent).toContain("1hour");
    rerender(<SleepStats {...week({ 22: ["Sleep", "Sleep", "Sleep"] })} />);
    expect(container.textContent).toContain("3h average");
  });

  it("goes from one day's mood to another, and undims in a week without that day", () => {
    const ratings = new Map([["2026-09-21", 5], ["2026-09-22", 1]]);
    const { container, rerender } = render(<MoodSummary {...week({}, { ratings })} />);
    press("Monday: Good");
    expect(container.textContent).toContain("Monday · Good");
    press("Tuesday: Low");
    expect(container.textContent).toContain("Tuesday · Low");
    rerender(<MoodSummary {...week({}, { days: NEXT, ratings: new Map([["2026-09-28", 5]]) })} />);
    expect(container.querySelector(".opacity-40")).toBeNull();
  });

  it("keeps a picked kind of hours from the week to its days", () => {
    render(<ProductivityRatio {...week({ 21: ["Work", "Work"], 22: ["Scroll"] })} />);
    press(/Productive/);
    press("By day");
    expect(screen.getByRole("button", { name: /Productive/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Work")).toBeTruthy();
    expect((screen.getByRole("button", { name: /Other/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
