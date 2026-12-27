import { describe, expect, it } from "vitest";

import { splitPillRows } from "@/lib/tracker/pill-rows";

const length = (name: string) => name.length;

describe("splitPillRows", () => {
  it("keeps the order and loses nothing", () => {
    const names = ["Sleep", "Work", "Reading", "Cooking", "Exercise", "Chores", "Movies"];
    expect(splitPillRows(names, length).flat()).toEqual(names);
    expect(splitPillRows(names, length)[0]).toEqual(names.slice(0, 4));
  });

  it("balances by width, not by count", () => {
    const names = ["A very long activity name indeed", "One", "Two", "Six"];
    expect(splitPillRows(names, length)).toEqual([[names[0]], names.slice(1)]);
  });

  it("leaves a few on one row", () => {
    expect(splitPillRows(["One", "Two", "Six"], length)).toEqual([["One", "Two", "Six"]]);
  });
});
