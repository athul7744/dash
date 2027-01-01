import { countByMonth, describeGap, dueStatus, formatAmount, parseAmount, recallSince } from "@/lib/events/recall";

const now = new Date(2026, 11, 27, 15, 0);
const day = (offset: number) => new Date(2026, 11, 27 + offset);

describe("describeGap", () => {
  it.each([
    [1, "1", "day"],
    [1.24, "1.2", "days"],
    [0.01, "0.1", "days"],
    [21, "3", "weeks"],
    [91, "3", "months"],
    [730, "2", "years"],
  ])("%s days", (days, n, unit) => {
    expect(describeGap(days)).toEqual({ n, unit });
  });
});

describe("dueStatus", () => {
  it("goes by the gap only when there is no date, and says nothing with neither", () => {
    expect(dueStatus(true, null, now)).toEqual({ tone: "late", label: "Overdue" });
    expect(dueStatus(true, day(5), now)?.label).toBe("In 5 days");
    expect(dueStatus(false, null, now)).toBeNull();
  });

  it.each([
    [-2, "late", "2 days late"],
    [-1, "late", "1 day late"],
    [0, "soon", "Due today"],
    [1, "soon", "Due tomorrow"],
    [6, "later", "In 6 days"],
    [90, "later", "Due Mar 27"],
    [400, "later", "Due Jan 2028"],
  ])("%s days out", (offset, tone, label) => {
    expect(dueStatus(false, day(offset), now)).toEqual({ tone, label });
  });
});

describe("amounts", () => {
  it("writes money before the number and other units after it", () => {
    expect(formatAmount(12.345, "$")).toBe("$12.35");
    expect(formatAmount(5.5, "km")).toBe("5.5 km");
    expect(formatAmount(3, "")).toBe("3");
  });

  it("reads what people type, and nothing that isn't a number", () => {
    expect(["1,200.50", " 5 ", ".5", "7."].map(parseAmount)).toEqual([1200.5, 5, 0.5, 7]);
    expect(["", "lots", "5km", "1.2.3", "-4", "."].map(parseAmount)).toEqual([null, null, null, null, null, null]);
  });
});

describe("countByMonth", () => {
  const timeZone = process.env.TZ;
  afterEach(() => {
    if (timeZone === undefined) delete process.env.TZ;
    else process.env.TZ = timeZone;
  });

  const at = (year: number, month: number, date = 15) => ({ thing: "a", at: new Date(year, month, date, 12).toISOString() });

  it("runs from eleven months ago to this month, across a year's end", () => {
    const counts = countByMonth([at(2027, 0, 2), at(2026, 11), at(2026, 11), at(2026, 1, 1), at(2026, 0, 31)], new Date(2027, 0, 3));
    expect(counts.get("a")).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1]);
  });

  it("keeps things apart, and skips what has no date or no thing", () => {
    const counts = countByMonth([at(2026, 11), { ...at(2026, 10), thing: "b" }, { thing: "c", at: null }, { ...at(2026, 11), thing: null }], now);
    expect([...counts.keys()]).toEqual(["a", "b"]);
    expect(counts.get("b")?.[10]).toBe(1);
  });

  it("uses the clock of the day it was logged, not today's", () => {
    process.env.TZ = "America/New_York";
    // 00:30 on 1 July in summer time; under December's offset it would be 30 June.
    const counts = countByMonth([{ thing: "a", at: "2026-07-01T04:30:00.000Z" }], new Date("2026-12-27T17:00:00.000Z"));
    expect(counts.get("a")).toEqual([0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0]);
  });

  it("asks for dates from just before the oldest bar", () => {
    expect(recallSince(now)).toBe("2025-12-31");
  });
});
