/// <reference types="vitest/globals" />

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
