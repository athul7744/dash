/// <reference types="vitest/globals" />

import { dueTime, withDueTime } from "@/lib/tasks/due-time";
import { getDueDateInfo } from "@/lib/tasks/tasks";

describe("getDueDateInfo", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 15, 14, 30));
  });
  afterEach(() => vi.useRealTimers());

  const label = (day: number, hour = 0) => getDueDateInfo(new Date(2026, 5, day, hour))?.label;

  it("counts whole days, whatever the hour", () => {
    expect(label(14, 23)).toBe("Overdue");
    expect(label(15, 1)).toBe("Due today");
    expect(label(15, 23)).toBe("Due today");
    expect(label(16)).toBe("In 1 day");
    expect(label(20, 23)).toBe("In 5 days");
  });

  it("tells a time that was picked from a moment that wasn't", () => {
    const due = withDueTime(new Date(2026, 5, 15, 11, 7), "16:05");
    expect(dueTime(due)).toBe("16:05");
    // As it comes back from the database, and from the server.
    expect(dueTime(new Date(due.toISOString()))).toBe("16:05");
    expect(dueTime(new Date(due.toISOString().replace(".000Z", "+00:00")))).toBe("16:05");
    expect(getDueDateInfo(due)).toMatchObject({ label: "Today, 16:05", when: "today" });
    expect(withDueTime(due, null)).toEqual(new Date(2026, 5, 15));
    for (const other of [undefined, new Date(2026, 5, 15), new Date(2026, 5, 15, 9, 30), new Date(2026, 5, 15, 9, 30, 1, 250)]) expect(dueTime(other)).toBeNull();
  });

  it("says when it is due in a form code can compare", () => {
    const when = (day: number) => getDueDateInfo(new Date(2026, 5, day, 12)).when;
    expect([14, 15, 16].map(when)).toEqual(["overdue", "today", "later"]);
    expect(getDueDateInfo(undefined).when).toBeNull();
  });

  it("keeps red for what is late", () => {
    expect(getDueDateInfo(new Date(2026, 5, 14))?.bg).toContain("red");
    for (const day of [15, 16, 30]) expect(getDueDateInfo(new Date(2026, 5, day))?.bg).not.toContain("red");
  });
});
