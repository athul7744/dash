import { describe, expect, it } from "vitest";

import { ERASER_BRUSH, hourAtPoint, hoursBetween, joinHours, strokeInk } from "@/lib/tracker/hour-runs";

/** A day from `{ start: activity }` spans, `end` exclusive. */
const day = (...spans: [number, number, string][]) => (hour: number) =>
  spans.find(([start, end]) => hour >= start && hour < end)?.[2];

const blocks = (slots: ReturnType<typeof joinHours>) =>
  slots.filter((slot) => slot.startsRun).map((slot) => [slot.hour, slot.activity, slot.length]);

describe("joinHours", () => {
  it("joins neighbouring hours of one activity into a block", () => {
    const slots = joinHours(day([0, 7, "Sleep"], [7, 8, "Exercise"], [8, 24, "Work"]));
    expect(blocks(slots)).toEqual([[0, "Sleep", 7], [7, "Exercise", 1], [8, "Work", 16]]);
    expect(slots.map((slot) => slot.hour)).toEqual(Array.from({ length: 24 }, (_, i) => i));
  });

  it("marks only the ends of a block", () => {
    const slots = joinHours(day([0, 3, "Sleep"]));
    expect(slots.slice(0, 3).map((slot) => [slot.startsRun, slot.endsRun])).toEqual([[true, false], [false, false], [false, true]]);
  });

  it("gives a lone hour both ends", () => {
    const slot = joinHours(day([5, 6, "Work"]))[5];
    expect([slot.startsRun, slot.endsRun, slot.length]).toEqual([true, true, 1]);
  });

  it("joins empty hours with each other, never with a filled one", () => {
    expect(blocks(joinHours(day([10, 12, "Work"])))).toEqual([[0, null, 10], [10, "Work", 2], [12, null, 12]]);
  });

  it("keeps two activities apart when the same one comes back later", () => {
    const slots = joinHours(day([0, 2, "Work"], [2, 3, "Cooking"], [3, 24, "Work"]));
    expect(blocks(slots)).toEqual([[0, "Work", 2], [2, "Cooking", 1], [3, "Work", 21]]);
  });

  it("closes a block at the end of a row and opens it again below", () => {
    const slots = joinHours(day([0, 8, "Sleep"], [8, 24, "Work"]), 6);
    expect(blocks(slots)).toEqual([[0, "Sleep", 6], [6, "Sleep", 2], [8, "Work", 4], [12, "Work", 6], [18, "Work", 6]]);
    expect(slots[5].endsRun).toBe(true);
    expect(slots[6].startsRun).toBe(true);
  });
});

describe("hoursBetween", () => {
  it("covers the hours a fast drag skipped, in either direction", () => {
    expect(hoursBetween(3, 7)).toEqual([3, 4, 5, 6, 7]);
    expect(hoursBetween(7, 3)).toEqual([3, 4, 5, 6, 7]);
  });

  it("is the one hour when a stroke starts", () => {
    expect(hoursBetween(null, 4)).toEqual([4]);
  });
});

describe("strokeInk", () => {
  it("paints the brush over anything else", () => {
    expect(strokeInk("Work", undefined)).toBe("Work");
    expect(strokeInk("Work", "Sleep")).toBe("Work");
  });

  it("clears an hour that already holds the brush, and with the eraser", () => {
    expect(strokeInk("Work", "Work")).toBeNull();
    expect(strokeInk(ERASER_BRUSH, "Sleep")).toBeNull();
  });

  it("writes nothing with no brush picked", () => {
    expect(strokeInk(null, "Sleep")).toBeUndefined();
  });
});

describe("hourAtPoint", () => {
  const box = { left: 100, top: 200, width: 120, height: 480 };

  it("reads hours down a column", () => {
    expect(hourAtPoint({ x: 150, y: 200 }, box, 1)).toBe(0);
    expect(hourAtPoint({ x: 150, y: 419 }, box, 1)).toBe(10);
  });

  it("stays in the column when the finger strays out of it", () => {
    expect(hourAtPoint({ x: 0, y: 301 }, box, 1)).toBe(5);
    expect(hourAtPoint({ x: 150, y: 5000 }, box, 1)).toBe(23);
    expect(hourAtPoint({ x: 150, y: 0 }, box, 1)).toBe(0);
  });

  it("reads hours across one row, and six to a row", () => {
    expect(hourAtPoint({ x: 100 + 5 * 13, y: 210 }, box, 24)).toBe(13);
    expect(hourAtPoint({ x: 100 + 20 * 2 + 1, y: 200 + 120 + 1 }, box, 6)).toBe(8);
  });
});
