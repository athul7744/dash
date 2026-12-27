import { describe, expect, it } from "vitest";

import { arcPath, describeRing, hourRuns, nowPoint } from "@/lib/dashboard/day-ring";

const day = (fill: Record<number, string>) => Array.from({ length: 24 }, (_, hour) => fill[hour] ?? null);
const all = (activity: string | null) => Array.from({ length: 24 }, () => activity);

describe("hourRuns", () => {
  it("joins equal neighbours and covers the whole day", () => {
    expect(hourRuns(day({ 0: "Sleep", 1: "Sleep", 2: "Read", 4: "Read" }))).toEqual([
      { start: 0, end: 2, activity: "Sleep" },
      { start: 2, end: 3, activity: "Read" },
      { start: 3, end: 4, activity: null },
      { start: 4, end: 5, activity: "Read" },
      { start: 5, end: 24, activity: null },
    ]);
  });

  it("does not join the day's two midnights", () => {
    const runs = hourRuns(day({ 0: "Sleep", 23: "Sleep" }));
    expect(runs).toHaveLength(3);
  });

  it("makes one run of a day that is all one thing, or empty", () => {
    expect(hourRuns(all("Sleep"))).toEqual([{ start: 0, end: 24, activity: "Sleep" }]);
    expect(hourRuns(all(null))).toEqual([{ start: 0, end: 24, activity: null }]);
  });
});

describe("arcPath", () => {
  it("starts midnight at the bottom and runs clockwise, up the left side", () => {
    // Midnight to 8: from beside (170, 336) to the upper left.
    expect(arcPath({ start: 0, end: 8 })).toBe(
      "M167.0 336.0 A166 166 0 0 1 24.8 89.6 L50.7 104.6 A136 136 0 0 0 167.0 306.0 Z",
    );
  });

  it("takes the long way round for a run of more than half the day", () => {
    expect(arcPath({ start: 0, end: 13 })).toMatch(/A166 166 0 1 1 .*A136 136 0 1 0 /);
    expect(arcPath({ start: 0, end: 12 })).toMatch(/A166 166 0 0 1 .*A136 136 0 0 0 /);
  });

  it("draws the whole day as two closed circles, not an arc back to its own start", () => {
    const path = arcPath({ start: 0, end: 24 });
    expect(path.match(/Z/g)).toHaveLength(2);
    expect(path).toContain("A166 166 0 0 1 170.0 4.0");
    expect(path).toContain("A136 136 0 0 1 170.0 34.0");
  });
});

describe("nowPoint", () => {
  const at = (hours: number, minutes = 0) => {
    const { x, y } = nowPoint(new Date(2026, 0, 5, hours, minutes));
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
  };

  it("puts noon on top, midnight at the bottom, 6 left and 18 right", () => {
    expect(at(0)).toEqual([170, 321]);
    expect(at(6)).toEqual([19, 170]);
    expect(at(12)).toEqual([170, 19]);
    expect(at(18)).toEqual([321, 170]);
  });

  it("counts minutes", () => {
    expect(at(6, 30)).not.toEqual(at(6));
  });
});

describe("describeRing", () => {
  it("says what was logged and when", () => {
    expect(describeRing(hourRuns(day({ 0: "Sleep", 1: "Sleep", 23: "Read" })))).toBe(
      "Your day as a ring, 3 of 24 hours logged. Sleep 00:00 to 02:00, Read 23:00 to 00:00.",
    );
  });

  it("says so when nothing is", () => {
    expect(describeRing(hourRuns(all(null)))).toBe("Your day as a ring. Nothing logged yet.");
  });
});
