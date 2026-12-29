/// <reference types="vitest/globals" />

/** The small movements that answer an action. jsdom has no `animate`, so it is stood in for. */

import { burst, move, starred } from "@/lib/shared/flourish";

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
  button.innerHTML = "<svg></svg>";
  button.getBoundingClientRect = () => box;
  document.body.append(button);
});

afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  delete (Element.prototype as Partial<Element>).animate;
});

const bursts = () => document.querySelectorAll<SVGElement>("[data-burst]");

it("throws the marks off the middle of what was pressed, then clears them away", () => {
  burst(button);
  const [svg] = bursts();
  expect([svg.style.left, svg.style.top, svg.style.width]).toEqual(["72px", "22px", "96px"]);
  expect(svg.style.pointerEvents).toBe("none");
  vi.runAllTimers();
  expect(bursts()).toHaveLength(0);
});

it("celebrates a star lit, and only moves one put out", () => {
  starred(button, false);
  expect(played).toEqual([button.querySelector("svg")]);
  expect(bursts()).toHaveLength(0);
  starred(button, true);
  expect(bursts()).toHaveLength(1);
});

it("stays still when less motion is asked for", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  move(button, "pop");
  burst(button);
  expect(played).toEqual([]);
  expect(bursts()).toHaveLength(0);
});
