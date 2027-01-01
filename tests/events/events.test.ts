/// <reference types="vitest/globals" />

// events.ts pulls in the DB + link/notes helpers at import; stub them so the
// pure parse/stats functions can be exercised without PowerSync.
vi.mock("@/lib/powersync/db", () => ({ db: { execute: vi.fn(), getOptional: vi.fn(), getAll: vi.fn(), writeTransaction: vi.fn() } }));
vi.mock("@/lib/notes/notes", () => ({ ensureSystemPage: vi.fn(async () => "page-1"), nextSortRank: vi.fn(async () => "a0") }));
vi.mock("@/lib/links/links", () => ({ deleteEntityEdges: vi.fn() }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: vi.fn(async () => "user-1") }));

import { eventStanding, logOccurrence, parseEventContent, parseOccurrenceContent } from "@/lib/events/events";
import type { EventSchedule } from "@/lib/events/schedule";
import { db } from "@/lib/powersync/db";

describe("parseEventContent", () => {
  it("defaults a missing/blank thing to a log-only (null schedule) shape", () => {
    const c = parseEventContent("{}");
    expect(c.schedule).toBeNull();
    expect(c.active).toBe(true);
    expect(c.daysBefore).toBe(3);
    expect(c.defaultPlace).toBe("");
  });

  it("keeps a valid interval schedule and tolerates a malformed one", () => {
    expect(parseEventContent(JSON.stringify({ schedule: { freq: "interval", days: 3 } })).schedule).toEqual({ freq: "interval", days: 3 });
    expect(parseEventContent(JSON.stringify({ schedule: { freq: "bogus" } })).schedule).toBeNull();
    expect(parseEventContent("not json").schedule).toBeNull();
  });
});

describe("parseOccurrenceContent", () => {
  it("reads at/action/place/note/source/subjectKind with defaults", () => {
    expect(
      parseOccurrenceContent(JSON.stringify({ at: "2026-07-01T10:00:00.000Z", action: "Repaired", place: "Home", source: "task", subjectKind: "note" })),
    ).toEqual({
      at: "2026-07-01T10:00:00.000Z",
      action: "Repaired",
      place: "Home",
      note: "",
      amount: null,
      source: "task",
      subjectKind: "note",
      subjectId: "",
    });
    expect(parseOccurrenceContent("{}")).toEqual({ at: "", action: "", place: "", note: "", amount: null, source: "manual", subjectKind: "event", subjectId: "" });
  });

  it("defaults an unknown subjectKind to event", () => {
    expect(parseOccurrenceContent(JSON.stringify({ subjectKind: "bogus" })).subjectKind).toBe("event");
  });
});

describe("eventStanding", () => {
  const now = new Date(2027, 0, 8, 9);
  const at = (...day: [number, number, number, number?]) => new Date(...day).toISOString();
  const event = (schedule: EventSchedule | null, patch = {}) => ({ schedule, active: true, lastMaterializedKey: null, skippedThrough: null, ...patch });
  const log = (count: number, days: number, firstAt: string, lastAt: string) => ({ count, days, firstAt, lastAt });
  const label = (...args: Parameters<typeof eventStanding>) => eventStanding(...args).due?.label ?? null;

  it("has nothing to say when never logged", () => {
    expect(eventStanding(event(null), undefined, null, now)).toEqual({ stats: { count: 0, lastAt: null, expectedGapDays: null }, next: null, due: null });
  });

  it("counts a round as late for as long as its task is open, not as the next one", () => {
    const rent = event({ freq: "monthly", day: 5 }, { lastMaterializedKey: "2027-01-05" });
    const paid = log(6, 6, at(2026, 6, 5), at(2026, 11, 5));
    expect(label(rent, paid, new Date(2027, 0, 5), now)).toBe("3 days late");
    expect(label(rent, paid, new Date(2027, 0, 5), new Date(2027, 0, 4, 9))).toBe("Due tomorrow");
    // Done: the next one.
    expect(label(rent, paid, null, now)).toBe("In 28 days");
  });

  it("never goes by the gap when there is a schedule", () => {
    const yearly = event({ freq: "yearly", month: 1, day: 10 }, { lastMaterializedKey: "2026-02-10" });
    expect(label(yearly, log(3, 3, at(2026, 0, 10), at(2026, 1, 10)), null, now)).toBe("In 33 days");
    expect(label(event({ freq: "interval", days: 3 }), log(5, 5, at(2026, 11, 1), at(2027, 0, 1)), null, now)).toBe("4 days late");
    expect(label(event({ freq: "interval", days: 3 }, { active: false }), log(5, 5, at(2026, 11, 1), at(2027, 0, 1)), null, now)).toBeNull();
  });

  it("needs three days of entries before the usual gap makes anything overdue", () => {
    expect(label(event(null), log(2, 1, at(2027, 0, 6, 8), at(2027, 0, 6, 9)), null, now)).toBeNull();
    expect(label(event(null), log(9, 2, at(2026, 11, 1), at(2026, 11, 2)), null, now)).toBeNull();
    expect(label(event(null), log(3, 3, at(2026, 11, 1), at(2026, 11, 29)), null, new Date(2027, 0, 20))).toBe("Overdue");
    // Two on one day don't shorten the gap: 10 days apart, last done 9 days ago.
    const { stats, due } = eventStanding(event(null), log(6, 3, at(2026, 11, 10, 9), at(2026, 11, 30, 9)), null, now);
    expect([stats.expectedGapDays, due]).toEqual([10, null]);
  });

  it("takes one that has been quiet for five gaps as stopped, not overdue", () => {
    const daily = log(5, 5, at(2026, 11, 1, 9), at(2026, 11, 9, 9));
    expect(label(event(null), daily, null, new Date(2026, 11, 18, 9))).toBe("Overdue");
    expect(label(event(null), daily, null, new Date(2026, 11, 20, 9))).toBeNull();
    // A schedule says when it is due, so that one stays late.
    expect(label(event({ freq: "interval", days: 2 }), daily, null, new Date(2026, 11, 20, 9))).toBe("9 days late");
  });
});

describe("logOccurrence", () => {
  const written = () => JSON.parse((vi.mocked(db.execute).mock.lastCall?.[1] as string[])[4]) as { at?: string };

  it("stamps now when it isn't told when", async () => {
    await logOccurrence("e1");
    expect(Math.abs(Date.now() - Date.parse(written().at ?? ""))).toBeLessThan(5_000);
  });

  it("keeps the date it is given, and writes none for null", async () => {
    await logOccurrence("e1", { at: "2026-07-01T10:00:00.000Z" });
    expect(written().at).toBe("2026-07-01T10:00:00.000Z");
    await logOccurrence("e1", { at: null });
    expect(written()).not.toHaveProperty("at");
  });
});
