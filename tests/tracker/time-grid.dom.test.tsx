/// <reference types="vitest/globals" />

/**
 * The hours grid, in each of its three layouts.
 *
 * Its day names are the way into each day's own page, so the href has to be the
 * *local* calendar key — a UTC-derived one would send anyone west of UTC to the day
 * before. Its hours are painted by drag, tap or key: which hours a stroke covers,
 * and when a touch is left to scroll, are checked here against a boxed-out layout,
 * since jsdom measures nothing itself. How it looks is checked by eye.
 */

import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The grid reads the week's highlights (a mark beside each day's name), which
// reaches the PowerSync client through the highlights lib — jsdom has no Worker.
vi.mock("@/lib/powersync/db", () => ({ db: { execute: vi.fn(), writeTransaction: vi.fn() } }));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) =>
    React.createElement("a", { href, ...rest }, children),
}));

// The week's events: one day has two (tag colours rose + lime), the rest none.
vi.mock("@/hooks/use-highlights", () => ({
  useHighlightsForDays: (dayKeys: string[]) => {
    const byDay = new Map();
    if (dayKeys.includes("2026-09-20")) {
      byDay.set("2026-09-20", [{ id: "e1", at: "2026-09-20", title: "Left the job", note: "", emoji: null, tagIds: ["t1", "t2"], sortRank: "a" }]);
    }
    return byDay;
  },
}));

vi.mock("@/hooks/use-tags", () => ({
  useAllTags: () => ({
    tags: [
      { id: "t1", name: "AI", color: "rose" },
      { id: "t2", name: "Health", color: "lime" },
    ],
    isLoading: false,
  }),
}));

import { TimeGrid, type GridCell, type GridData } from "@/components/tracker/TimeGrid";
import { ERASER_BRUSH } from "@/lib/tracker/hour-runs";
import type { Mood } from "@/lib/tracker/moods";

let container: HTMLDivElement;
let root: Root;

const render = (days: Date[]) => {
  act(() => {
    root.render(
      <TimeGrid days={days} data={new Map()} colorMap={{}} brush={null} onPaint={() => {}} moods={[]} />,
    );
  });
};

const dayLinks = () => [...container.querySelectorAll("a[href^='/day/']")];

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("TimeGrid's day names", () => {
  it("links each one to that day", () => {
    render([new Date(2026, 8, 20), new Date(2026, 8, 21)]);
    expect(dayLinks().map((a) => a.getAttribute("href"))).toEqual(["/day/2026-09-20", "/day/2026-09-21"]);
  });

  it("uses the local calendar day, not a UTC one", () => {
    // Late on the 20th local time is already the 21st in UTC. Deriving the key
    // from the instant would open the wrong day for most of the world.
    render([new Date(2026, 8, 20, 23, 30), new Date(2026, 8, 21, 23, 30)]);
    expect(dayLinks()[0].getAttribute("href")).toBe("/day/2026-09-20");
  });

  it("names the day it opens", () => {
    render([new Date(2026, 8, 20), new Date(2026, 8, 21)]);
    expect(dayLinks()[0].getAttribute("title")).toBe("Open 20 September 2026");
    expect(dayLinks()[0].textContent).toBe("Sun 20");
  });

  it("marks a day that is a highlight beside its name, in its tag colours", () => {
    render([new Date(2026, 8, 20), new Date(2026, 8, 21)]);

    const [marked, plain] = dayLinks();
    const mark = marked.querySelector("span[aria-hidden]") as HTMLElement | null;

    expect(mark).not.toBeNull();
    // Beside the name, not pushed to the far edge of the column.
    expect(marked.firstElementChild?.textContent).toBe("Sun 20");
    expect(marked.children[1]).toBe(mark);
    // Two tags, so the mark is split between their hexes rather than one fill.
    expect(mark!.style.backgroundImage).toContain("linear-gradient");
    expect(mark!.style.backgroundImage).toContain("#fb7185");
    expect(mark!.style.backgroundImage).toContain("#a3e635");

    // A day with no event says nothing about events.
    expect(plain.querySelector("span[aria-hidden]")).toBeNull();
  });

  it("gives one link per day and no more", () => {
    render([new Date(2026, 8, 20), new Date(2026, 8, 21), new Date(2026, 8, 22)]);
    expect(dayLinks()).toHaveLength(3);
  });
});

/* ── Painting ───────────────────────────────────────────────────── */

const MOODS: Mood[] = [
  { id: "m1", label: "Low", color: "yellow", value: 1 },
  { id: "m2", label: "Great", color: "blue", value: 2 },
];

/** Monday 21 to Sunday 27 September 2026: a week that is over, so none of it is today. */
const WEEK = Array.from({ length: 7 }, (_, i) => new Date(2026, 8, 21 + i));

const setPhone = (phone: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: phone && query.includes("max-width: 639px"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  })) as unknown as typeof window.matchMedia;
};

let painted: string[];
let strokes: number;

/** Keeps the grid's data the way the hook does, and notes each write. */
function Host({ days, brush, initial = {} }: { days: Date[]; brush: string | null; initial?: Record<string, string> }) {
  const [data, setData] = useState<GridData>(() => new Map(Object.entries(initial).map(([key, activityName]) => [key, { activityName }])));
  return (
    <TimeGrid
      days={days}
      data={data}
      colorMap={{ Work: "indigo", Sleep: "slate" }}
      brush={brush}
      moods={MOODS}
      ratings={new Map([["2026-09-22", 2]])}
      onStroke={() => { strokes += 1; }}
      onPaint={(day, hour, _existing: GridCell | undefined, activity) => {
        painted.push(`${day.getDate()}@${hour}=${activity ?? "-"}`);
        const key = `2026-09-${day.getDate()}|${String(hour).padStart(2, "0")}`;
        setData((current) => {
          const next = new Map(current);
          if (activity) next.set(key, { activityName: activity });
          else next.delete(key);
          return next;
        });
      }}
    />
  );
}

const mount = (props: React.ComponentProps<typeof Host>) => act(() => root.render(<Host {...props} />));
const hoursOf = (dayKey: string) => container.querySelector<HTMLElement>(`[data-day="${dayKey}"] [role="group"], [data-day="${dayKey}"][role="group"]`);
const hour = (dayKey: string, h: number) => container.querySelector<HTMLElement>(`[data-day="${dayKey}"] [data-hour="${h}"]`)!;

/** Give a day's hour area a box, so a point in it means an hour. */
const box = (area: HTMLElement, width: number, height: number) => {
  area.getBoundingClientRect = () => ({ left: 0, top: 0, width, height, right: width, bottom: height, x: 0, y: 0, toJSON: () => ({}) });
  return area;
};

const pointer = (el: HTMLElement, type: string, x: number, y: number, init: PointerEventInit = {}) =>
  act(() => void el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === "pointerup" ? 0 : 1, clientX: x, clientY: y, pointerId: 1, ...init })));

describe("painting hours", () => {
  beforeEach(() => {
    painted = [];
    strokes = 0;
    setPhone(false);
  });
  afterEach(() => setPhone(false));

  it("says when each stroke starts, once", () => {
    mount({ days: WEEK, brush: "Work" });
    const area = box(hoursOf("2026-09-23")!, 240, 42);
    for (const from of [25, 105]) {
      pointer(area, "pointerdown", from, 10);
      pointer(area, "pointermove", from + 40, 10);
      pointer(area, "pointerup", from + 40, 10);
    }
    expect(strokes).toBe(2);
    expect(painted).toHaveLength(10);
  });

  it("fills the hours a fast drag jumped over, each once", () => {
    mount({ days: WEEK, brush: "Work" });
    const area = box(hoursOf("2026-09-23")!, 240, 42);
    pointer(area, "pointerdown", 25, 10);
    pointer(area, "pointermove", 65, 10);
    pointer(area, "pointermove", 45, 10);
    pointer(area, "pointerup", 45, 10);
    expect(painted).toEqual(["23@2=Work", "23@3=Work", "23@4=Work", "23@5=Work", "23@6=Work"]);
  });

  it("stops when the pointer lifts", () => {
    mount({ days: WEEK, brush: "Work" });
    const area = box(hoursOf("2026-09-23")!, 240, 42);
    pointer(area, "pointerdown", 25, 10);
    pointer(area, "pointerup", 25, 10);
    pointer(area, "pointermove", 95, 10);
    expect(painted).toEqual(["23@2=Work"]);
  });

  it("ends a stroke whose lift was never seen", () => {
    mount({ days: WEEK, brush: "Work" });
    const area = box(hoursOf("2026-09-23")!, 240, 42);
    pointer(area, "pointerdown", 25, 10);
    pointer(area, "pointermove", 95, 10, { buttons: 0 });
    pointer(area, "pointermove", 125, 10);
    expect(painted).toEqual(["23@2=Work"]);
  });

  it("ends a stroke when its hours lose the pointer", () => {
    mount({ days: WEEK, brush: "Work" });
    const area = box(hoursOf("2026-09-23")!, 240, 42);
    pointer(area, "pointerdown", 25, 10);
    pointer(area, "lostpointercapture", 25, 10);
    pointer(area, "pointermove", 95, 10);
    expect(painted).toEqual(["23@2=Work"]);
  });

  it("keeps a stroke out of every other day", () => {
    mount({ days: WEEK, brush: "Work" });
    pointer(box(hoursOf("2026-09-23")!, 240, 42), "pointerdown", 25, 10);
    pointer(box(hoursOf("2026-09-24")!, 240, 42), "pointermove", 95, 10);
    expect(painted).toEqual(["23@2=Work"]);
  });

  it("paints one hour with a tap and clears it with the next", () => {
    mount({ days: WEEK, brush: "Work" });
    const area = box(hoursOf("2026-09-23")!, 240, 42);
    for (let tap = 0; tap < 2; tap++) {
      pointer(area, "pointerdown", 95, 10);
      pointer(area, "pointerup", 95, 10);
      // The click a browser sends after a press must not paint a second time.
      act(() => void hour("2026-09-23", 9).dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })));
    }
    expect(painted).toEqual(["23@9=Work", "23@9=-"]);
  });

  it("clears with the eraser, over any activity", () => {
    mount({ days: WEEK, brush: ERASER_BRUSH, initial: { "2026-09-23|09": "Work", "2026-09-23|10": "Sleep" } });
    const area = box(hoursOf("2026-09-23")!, 240, 42);
    pointer(area, "pointerdown", 95, 10);
    pointer(area, "pointermove", 105, 10);
    expect(painted).toEqual(["23@9=-", "23@10=-"]);
  });

  it("does nothing without a brush, and leaves the page to scroll", () => {
    setPhone(true);
    mount({ days: WEEK, brush: null });
    const area = box(container.querySelector<HTMLElement>('[role="group"]')!, 122, 504);
    pointer(area, "pointerdown", 60, 10);
    pointer(area, "pointermove", 60, 200);
    pointer(area, "pointerup", 60, 200);
    expect(painted).toEqual([]);
    expect(area.className).not.toContain("touch-none");

    mount({ days: WEEK, brush: "Work" });
    expect(container.querySelector('[role="group"]')!.className).toContain("touch-none");
  });

  it("drops a touch the browser turned into a scroll, where the page scrolls from the hours", () => {
    mount({ days: WEEK, brush: "Work" });
    const area = box(hoursOf("2026-09-23")!, 240, 42);
    pointer(area, "pointerdown", 25, 10, { pointerType: "touch" });
    pointer(area, "pointercancel", 25, 30, { pointerType: "touch" });
    expect(painted).toEqual([]);

    // Moving along the hours is a stroke, and takes the first hour with it.
    pointer(area, "pointerdown", 25, 10, { pointerType: "touch" });
    pointer(area, "pointermove", 45, 10, { pointerType: "touch" });
    expect(painted).toEqual(["23@2=Work", "23@3=Work", "23@4=Work"]);
  });

  it("paints from the keyboard, and arrows move between hours and days", () => {
    mount({ days: WEEK, brush: "Work" });
    act(() => hour("2026-09-22", 5).focus());
    const press = (key: string) => act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
    press("ArrowRight");
    expect(document.activeElement).toBe(hour("2026-09-22", 6));
    press("ArrowDown");
    expect(document.activeElement).toBe(hour("2026-09-23", 6));
    act(() => (document.activeElement as HTMLElement).click());
    expect(painted).toEqual(["23@6=Work"]);
    // One stop for the Tab key in the whole grid.
    expect(container.querySelectorAll('[data-hour][tabindex="0"]')).toHaveLength(1);
  });
});

describe("the week on a phone", () => {
  beforeEach(() => {
    painted = [];
    setPhone(true);
  });
  afterEach(() => setPhone(false));

  it("opens one day, and paints only that one", () => {
    mount({ days: WEEK, brush: "Work" });
    expect(container.querySelectorAll('[role="group"]')).toHaveLength(1);
    expect(container.querySelectorAll("a[href^='/day/']")).toHaveLength(1);
    // None of these days is today, so the first is open.
    expect(hoursOf("2026-09-21")).not.toBeNull();

    const slim = container.querySelector<HTMLElement>('[data-day="2026-09-24"]')!;
    pointer(slim.lastElementChild as HTMLElement, "pointerdown", 5, 5);
    pointer(slim.lastElementChild as HTMLElement, "pointerup", 5, 5);
    expect(painted).toEqual([]);
  });

  it("numbers every hour beside the days", () => {
    mount({ days: WEEK, brush: null });
    const numbers = [...container.querySelectorAll('[aria-hidden] > .h-\\[21px\\]')].map((el) => el.textContent).filter(Boolean);
    expect(numbers).toEqual(Array.from({ length: 24 }, (_, h) => String(h)));
  });

  it("keeps a swipe off the open day only while a brush is picked up", () => {
    mount({ days: WEEK, brush: "Work" });
    expect(hoursOf("2026-09-21")!.hasAttribute("data-no-swipe")).toBe(true);
    mount({ days: WEEK, brush: null });
    expect(hoursOf("2026-09-21")!.hasAttribute("data-no-swipe")).toBe(false);
  });

  it("widens the day whose header or hours are pressed", () => {
    mount({ days: WEEK, brush: "Work" });
    act(() => container.querySelector<HTMLElement>('[data-day="2026-09-22"] button')!.click());
    expect(hoursOf("2026-09-22")).not.toBeNull();
    expect(hoursOf("2026-09-21")).toBeNull();
    // Focus follows, since the button that was pressed is gone.
    expect(document.activeElement?.getAttribute("href")).toBe("/day/2026-09-22");

    act(() => (container.querySelector('[data-day="2026-09-25"]')!.lastElementChild as HTMLElement).click());
    expect(hoursOf("2026-09-25")).not.toBeNull();
    expect(painted).toEqual([]);
  });

  it("says a slim day's mood, and offers the open day's", () => {
    mount({ days: WEEK, brush: null });
    expect(container.querySelector('[data-day="2026-09-22"] button')!.getAttribute("aria-label")).toBe("Show Tuesday 22 September, mood Great");
    expect(container.querySelector('[data-day="2026-09-21"] [aria-label^="Mood on"]')!.getAttribute("aria-label")).toBe("Mood on Monday 21 September: not rated");
  });

  it("names a block once, with its length", () => {
    mount({ days: WEEK, brush: null, initial: Object.fromEntries([8, 9, 10].map((h) => [`2026-09-21|${String(h).padStart(2, "0")}`, "Work"])) });
    expect(hour("2026-09-21", 8).textContent).toBe("Work3h");
    expect(hour("2026-09-21", 9).textContent).toBe("");
    expect(hour("2026-09-21", 9).getAttribute("aria-label")).toBe("09:00, Work");
  });

  it("drags down the open day", () => {
    mount({ days: WEEK, brush: "Work" });
    const area = box(hoursOf("2026-09-21")!, 122, 504);
    pointer(area, "pointerdown", 60, 21 * 2 + 1);
    // Off to the side, over another day, and past the last hour.
    pointer(area, "pointermove", 300, 21 * 4 + 1);
    pointer(area, "pointerup", 300, 21 * 4 + 1);
    expect(painted).toEqual(["21@2=Work", "21@3=Work", "21@4=Work"]);
  });
});

describe("one-hour blocks in the week", () => {
  beforeEach(() => setPhone(false));

  it("are named on the block, and in full while pointed at", () => {
    mount({ days: WEEK, brush: null, initial: { "2026-09-23|09": "Work", ...Object.fromEntries([12, 13, 14].map((h) => [`2026-09-23|${h}`, "Sleep"])) } });
    const alone = hour("2026-09-23", 9);
    expect(alone.firstElementChild?.textContent).toBe("Work");
    expect(alone.querySelector("[data-slot=block-tag]")?.textContent).toBe("Work, 09:00");
    // One of these, not the browser's own as well.
    expect(alone.getAttribute("title")).toBeNull();
    expect(hour("2026-09-23", 12).textContent).toBe("Sleep");
    expect(hour("2026-09-23", 12).querySelector("[data-slot=block-tag]")).toBeNull();
  });
});

describe.each([["a phone", true], ["a desktop", false]])("one day on %s", (_, phone) => {
  beforeEach(() => {
    painted = [];
    setPhone(phone);
  });
  afterEach(() => setPhone(false));

  const halves = () => [...container.querySelectorAll<HTMLElement>('[role="group"]')].map((half) => box(half, 150, 432));

  it("names every block with its length, again where the afternoon picks it up", () => {
    mount({ days: [WEEK[0]], brush: null, initial: Object.fromEntries([["09", "Sleep"], ["11", "Work"], ["12", "Work"], ["13", "Work"]].map(([h, name]) => [`2026-09-21|${h}`, name])) });
    expect([9, 10, 11, 12, 13].map((h) => hour("2026-09-21", h).textContent)).toEqual(["9Sleep1h", "10", "11Work1h", "12Work2h", "13"]);
  });

  it("paints down the half it began in, however far the finger strays", () => {
    mount({ days: [WEEK[0]], brush: "Work" });
    const [morning, afternoon] = halves();
    pointer(morning, "pointerdown", 60, 36 * 9 + 1);
    pointer(morning, "pointermove", 400, 36 * 11 + 1);
    pointer(morning, "pointermove", 400, 5000);
    pointer(morning, "pointerup", 400, 5000);
    expect(painted).toEqual(["21@9=Work", "21@10=Work", "21@11=Work"]);
    pointer(afternoon, "pointerdown", 60, 1);
    expect(painted.at(-1)).toBe("21@12=Work");
  });

  it("moves an hour with the up and down arrows, and across to the other half", () => {
    mount({ days: [WEEK[0]], brush: null });
    act(() => hour("2026-09-21", 5).focus());
    const press = (key: string) => act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
    press("ArrowDown");
    press("ArrowRight");
    expect(document.activeElement).toBe(hour("2026-09-21", 18));
  });
});
