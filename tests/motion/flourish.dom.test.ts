/// <reference types="vitest/globals" />

/** The small movements that answer an action. jsdom has no `animate`, so it is stood in for. */

import { felt, logged, mark, move, starred, ticked } from "@/lib/shared/flourish";

const box = { left: 100, top: 50, width: 40, height: 40, right: 140, bottom: 90, x: 100, y: 50, toJSON: () => ({}) };
const played: Element[] = [];
let button: HTMLButtonElement;

beforeEach(() => {
  vi.useFakeTimers();
  played.length = 0;
  Element.prototype.animate = function (this: Element) {
    played.push(this);
    return {} as Animation;
  };
  button = document.createElement("button");
  button.innerHTML = "<svg><path data-hand></path></svg>";
  Element.prototype.getBoundingClientRect = () => box;
  document.body.append(button);
});

afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  delete (Element.prototype as Partial<Element>).animate;
});

const marks = () => [...document.querySelectorAll<SVGElement>("[data-mark]")].map((svg) => svg.dataset.mark);

it("draws a mark around what was pressed, then clears it away", () => {
  mark(button, "ring");
  const svg = document.querySelector<SVGElement>("[data-mark]")!;
  // 16px past each edge.
  expect([svg.style.translate, svg.style.width]).toEqual(["84px 34px", "72px"]);
  expect(svg.style.pointerEvents).toBe("none");
  vi.runAllTimers();
  expect(marks()).toEqual([]);
});

it("goes along when what was pressed moves", () => {
  mark(button, "halo");
  Element.prototype.getBoundingClientRect = () => ({ ...box, left: 130 });
  vi.advanceTimersByTime(50);
  expect(document.querySelector<SVGElement>("[data-mark]")!.style.translate).toBe("114px 34px");
});

it("gives a tick, a star, a mood and an event each its own mark", () => {
  ticked(button, true);
  starred(button, true);
  felt(button, "#fbbf24");
  logged(button);
  expect(marks()).toEqual(["ring", "glints", "halo", "lap"]);
  expect(played).toContain(button.querySelector("[data-hand]"));
});

it("only moves what is taken back", () => {
  ticked(button, false);
  starred(button, false);
  expect(played).toEqual([button, button.querySelector("svg")]);
  expect(marks()).toEqual([]);
});

it("stays still when less motion is asked for", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  move(button, "pop");
  mark(button, "ring");
  expect(played).toEqual([]);
  expect(marks()).toEqual([]);
});
