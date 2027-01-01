/// <reference types="vitest/globals" />

import { fireEvent, render, screen } from "@testing-library/react";

import { TaskMetadataEditor } from "@/components/tasks/TaskMetadataEditor";
import { dueTime, withDueTime } from "@/lib/tasks/due-time";

vi.mock("@/lib/powersync/db", () => ({ db: {} }));

/** The Android app reminds at a task's time, so an edit here must not lose it. */

// The calendar opens on this month.
const now = new Date();
const day = (date: number) => new Date(now.getFullYear(), now.getMonth(), date);

function openPicker(due: Date) {
  const onChange = vi.fn<(date: Date | undefined) => void>();
  render(<TaskMetadataEditor dueDate={due} onDueDateChange={onChange} selectedTagIds={[]} onSelectedTagIdsChange={() => {}} showTags={false} />);
  fireEvent.click(screen.getByRole("button", { name: /12th/ }));
  return onChange;
}

it("keeps the time set on the phone when another day is picked", () => {
  const onChange = openPicker(withDueTime(day(12), "16:05"));
  fireEvent.click(screen.getByRole("button", { name: /20th/ }));
  const picked = onChange.mock.calls[0][0]!;
  expect([picked.getDate(), dueTime(picked)]).toEqual([20, "16:05"]);
});

it("gives a day with no time none", () => {
  const onChange = openPicker(day(12));
  fireEvent.click(screen.getByRole("button", { name: /20th/ }));
  expect(onChange.mock.calls[0][0]).toEqual(day(20));
});
