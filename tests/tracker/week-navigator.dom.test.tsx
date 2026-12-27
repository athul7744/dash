import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { format } from "date-fns";
import { expect, it, vi } from "vitest";

import { WeekNavigator } from "@/components/tracker/WeekNavigator";

const onDateChange = vi.fn<(date: Date) => void>();
const lastPicked = () => format(onDateChange.mock.lastCall![0], "yyyy-MM-dd");

it("steps a week either way", () => {
  render(<WeekNavigator currentDate={new Date(2026, 11, 23)} onDateChange={onDateChange} pill />);
  fireEvent.click(screen.getByRole("button", { name: "Previous week" }));
  expect(lastPicked()).toBe("2026-12-16");
  fireEvent.click(screen.getByRole("button", { name: "Next week" }));
  expect(lastPicked()).toBe("2026-12-30");
});

it("says the week's dates, across months and years too", () => {
  const { container, rerender } = render(<WeekNavigator currentDate={new Date(2026, 11, 23)} onDateChange={onDateChange} />);
  expect(container.textContent).toContain("21 to 27 December2026");
  rerender(<WeekNavigator currentDate={new Date(2026, 11, 30)} onDateChange={onDateChange} />);
  expect(container.textContent).toContain("28 December to 3 January2026/27");
});

/** Open one of the two pickers and read what it offers. */
async function openPicker(name: RegExp) {
  fireEvent.click(screen.getByRole("combobox", { name }));
  return (await screen.findAllByRole("option")).map((option) => option.textContent);
}

const pick = async (name: string) => {
  const option = screen.getByRole("option", { name });
  // The list takes a click only on the option the pointer is over.
  fireEvent.mouseMove(option);
  fireEvent.pointerDown(option, { pointerType: "mouse" });
  await waitFor(() => expect(option.hasAttribute("data-highlighted")).toBe(true));
  fireEvent.click(option, { detail: 1 });
};

it("gives the days around New Year the year their week belongs to", () => {
  const { rerender } = render(<WeekNavigator currentDate={new Date(2026, 11, 30)} onDateChange={onDateChange} pill />);
  const says = (week: number, year: number) => {
    expect(screen.getByRole("combobox", { name: `Week ${week}, choose a week` })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: `${year}, choose a year` })).toBeTruthy();
  };
  says(53, 2026);
  rerender(<WeekNavigator currentDate={new Date(2027, 0, 2)} onDateChange={onDateChange} pill />);
  says(53, 2026);
  rerender(<WeekNavigator currentDate={new Date(2025, 11, 30)} onDateChange={onDateChange} pill />);
  says(1, 2026);
});

it("picks a week of the year it shows, 53 included", async () => {
  render(<WeekNavigator currentDate={new Date(2026, 11, 30)} onDateChange={onDateChange} pill />);
  expect((await openPicker(/choose a week/)).at(-1)).toBe("53");
  await pick("51");
  expect(lastPicked()).toBe("2026-12-16");
});

it("offers 52 weeks in a year that has 52", async () => {
  render(<WeekNavigator currentDate={new Date(2027, 5, 1)} onDateChange={onDateChange} pill />);
  expect((await openPicker(/choose a week/)).at(-1)).toBe("52");
});

it("keeps the week when the year changes, and falls back from 53 to 52", async () => {
  render(<WeekNavigator currentDate={new Date(2026, 11, 30)} onDateChange={onDateChange} pill />);
  await openPicker(/choose a year/);
  await pick("2027");
  expect(lastPicked()).toBe("2027-12-29");
});
