/// <reference types="vitest/globals" />

import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";

vi.mock("@/lib/powersync/db", () => ({ db: {} }));

import { RemindButton, RemindPanel } from "@/components/tasks/RemindButton";
import type { RemindPlan } from "@/lib/tasks/remind-plan";

const now = new Date(2027, 0, 10, 12);
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now }));
afterEach(() => vi.useRealTimers());

const changed = vi.fn();
function Bell({ plan: start = null }: { plan?: RemindPlan | null }) {
  const [plan, setPlan] = useState(start);
  const [open, setOpen] = useState(false);
  const due = new Date(2027, 0, 15);
  return (
    <>
      <RemindButton plan={plan} due={due} open={open} controls="panel" onToggle={() => setOpen(!open)} />
      <RemindPanel id="panel" plan={plan} due={due} open={open} onClose={() => setOpen(false)} onChange={(next) => { changed(next); setPlan(next); }} />
    </>
  );
}

it("turns on with a usual plan, and says when it will remind", async () => {
  render(<Bell />);
  fireEvent.click(screen.getByRole("button", { name: "Reminders" }));
  fireEvent.click(await screen.findByRole("switch", { name: "Remind me ahead" }));
  expect(changed).toHaveBeenLastCalledWith({ start: 3, every: 1, at: "09:00" });
  expect(screen.getByRole("status").textContent).toBe("3 reminders: Tue 12 Jan, Wed 13 Jan, Thu 14 Jan.");
  fireEvent.change(screen.getByLabelText("Days before it’s due"), { target: { value: "2" } });
  expect(changed).toHaveBeenLastCalledWith({ start: 2, every: 1, at: "09:00" });
  fireEvent.click(screen.getByRole("switch", { name: "Remind me ahead" }));
  expect(changed).toHaveBeenLastCalledWith(null);
});

it("keeps the last good number while the field is empty", async () => {
  render(<Bell plan={{ start: 4, every: 2, at: "08:00" }} />);
  fireEvent.click(screen.getByRole("button", { name: "Reminders, next Monday 11 January" }).parentElement!.querySelector("button")!);
  const days = (await screen.findByLabelText("Days before it’s due")) as HTMLInputElement;
  changed.mockClear();
  fireEvent.change(days, { target: { value: "" } });
  expect(changed).not.toHaveBeenCalled();
  fireEvent.blur(days);
  expect(days.value).toBe("4");
});

it("closes on Escape from the button that opened it, with nothing in the panel focused yet", async () => {
  render(<Bell />);
  const button = screen.getByRole("button", { name: "Reminders" });
  const outside = vi.fn();
  document.addEventListener("keydown", outside);
  fireEvent.keyDown(button, { key: "Escape" });
  expect(outside).toHaveBeenCalledTimes(1);
  fireEvent.click(button);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  fireEvent.keyDown(button, { key: "Escape" });
  expect(button.getAttribute("aria-expanded")).toBe("false");
  // A dialog around the card stays open.
  expect(outside).toHaveBeenCalledTimes(1);
  document.removeEventListener("keydown", outside);
});
