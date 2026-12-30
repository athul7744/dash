"use client";

/**
 * The small movements that answer an action. Each kind of action has its own, so it can
 * be told by its shape: a ring spreads from something finished, glints light around a
 * star, a halo opens behind a mood, and a hand goes round once for a logged event.
 * They are quick, stay near what was pressed and never bounce about.
 *
 * Called from the handler, never from an effect, so they mark what someone just did and
 * stay quiet when saved data loads. They run on the browser's own animations rather than
 * React state: nothing renders again, a plain editor node can use them, and a mark
 * outlives the row it came from. They move `scale`, `rotate` and `translate`, which
 * leaves `transform` to Motion.
 */

import { EASE } from "@/lib/shared/motion";

const still = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
const HOUSE = `cubic-bezier(${EASE.standard.join(",")})`;

const MOVES = {
  /** Something was picked. */
  pop: { ms: 260, frames: [{ scale: 0.8 }, { scale: 1.08, offset: 0.55 }, { scale: 1 }] },
  /** Starred: it turns upright as it grows. */
  star: { ms: 420, frames: [{ scale: 0.7, rotate: "-36deg" }, { scale: 1.14, rotate: "0deg", offset: 0.6 }, { scale: 1, rotate: "0deg" }] },
  /** Put back the way it was. */
  shrink: { ms: 200, frames: [{ scale: 1 }, { scale: 0.86, offset: 0.45 }, { scale: 1 }] },
  /** The arrow swings the way it points: back for undo, on for redo. */
  back: { ms: 340, frames: [{ rotate: "0deg" }, { rotate: "-38deg", offset: 0.4 }, { rotate: "0deg" }] },
  on: { ms: 340, frames: [{ rotate: "0deg" }, { rotate: "38deg", offset: 0.4 }, { rotate: "0deg" }] },
  /** Once round: another one picked at random, or a stopwatch's hand. */
  round: { ms: 560, frames: [{ rotate: "0deg" }, { rotate: "360deg" }] },
  /** A finished row lifts, one piece after another. */
  lift: { ms: 360, frames: [{ translate: "0 0" }, { translate: "0 -3px", offset: 0.4 }, { translate: "0 0" }] },
  /** An hour painted. */
  paint: { ms: 320, frames: [{ scale: "0.86 0.7" }, { scale: "1.05 1.12", offset: 0.5 }, { scale: "1 1" }] },
  /** Rubbing out. */
  rub: { ms: 380, frames: [{ translate: "0 0", rotate: "0deg" }, { translate: "-3px 1px", rotate: "-9deg" }, { translate: "3px -1px", rotate: "4deg" }, { translate: "0 0", rotate: "0deg" }] },
} satisfies Record<string, { ms: number; frames: Keyframe[] }>;

export type Move = keyof typeof MOVES;

/** Plays one movement on an element, over whatever it was still playing. */
export function move(element: Element | null | undefined, name: Move, delay = 0): void {
  if (!element || typeof element.animate !== "function" || still()) return;
  const { ms, frames } = MOVES[name];
  element.getAnimations?.().filter((a) => a.id === "flourish").forEach((a) => a.cancel());
  element.animate(frames, { id: "flourish", duration: ms, delay, easing: "ease-out" });
}

/** The same movement along a row, one after another. */
export function moveEach(row: Element | null | undefined, name: Move, step = 40): void {
  [...(row?.children ?? [])].forEach((child, i) => move(child, name, i * step));
}

const SVG = "http://www.w3.org/2000/svg";
/** How far a mark may reach past the element it is drawn around. */
const REACH = 16;

type Mark = "ring" | "glints" | "halo" | "lap";

function shape(svg: SVGElement, tag: "circle" | "path", attributes: Record<string, string | number>, frames: Keyframe[], options: KeyframeAnimationOptions) {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  svg.append(node);
  node.animate(frames, { fill: "both", easing: HOUSE, ...options });
}

/** Draws each mark around a circle of radius `r`, and says how long it takes. */
const MARKS: Record<Mark, (svg: SVGElement, r: number) => number> = {
  /** One thin ring spreads and fades. */
  ring(svg, r) {
    shape(svg, "circle", { r, fill: "none", stroke: "currentColor", "stroke-width": 2 }, [{ scale: 1, opacity: 0.7 }, { scale: (r + 12) / r, opacity: 0 }], { duration: 480 });
    return 480;
  },
  /** Four small glints light up in turn. */
  glints(svg, r) {
    const at = [[-52, 6], [38, 4.5], [142, 5], [222, 3.5]];
    at.forEach(([angle, size], i) => {
      const turn = (angle * Math.PI) / 180;
      const x = (Math.cos(turn) * (r + 5)).toFixed(2), y = (Math.sin(turn) * (r + 5)).toFixed(2), s = size, w = size * 0.2;
      const place = `translate(${x}px, ${y}px)`;
      shape(
        svg, "path",
        { d: `M0 ${-s}Q${w} ${-w} ${s} 0Q${w} ${w} 0 ${s}Q${-w} ${w} ${-s} 0Q${-w} ${-w} 0 ${-s}Z`, fill: "currentColor" },
        [{ transform: `${place} scale(0) rotate(-30deg)` }, { transform: `${place} scale(1) rotate(0deg)`, offset: 0.45 }, { transform: `${place} scale(0) rotate(20deg)` }],
        { duration: 420, delay: 90 + i * 55 },
      );
    });
    return 90 + 3 * 55 + 420;
  },
  /** A soft band of colour opens out. */
  halo(svg, r) {
    shape(svg, "circle", { r: r + 3, fill: "none", stroke: "currentColor", "stroke-width": 7 }, [{ scale: 0.9, opacity: 0.45 }, { scale: 1.22, opacity: 0 }], { duration: 640 });
    return 640;
  },
  /** A line runs once round, from the top. */
  lap(svg, r) {
    shape(
      svg, "circle",
      { r: r + 5, fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", pathLength: 1, "stroke-dasharray": "1 2", transform: "rotate(-90)" },
      [{ strokeDashoffset: 1, opacity: 0 }, { opacity: 0.9, offset: 0.1 }, { strokeDashoffset: 0, opacity: 0.9, offset: 0.75 }, { strokeDashoffset: 0, opacity: 0 }],
      { duration: 720 },
    );
    return 720;
  },
};

/**
 * Draws a mark around an element, on the page's body so a card can't clip it. `color` is
 * any CSS colour; the app's accent without one.
 */
export function mark(element: Element | null | undefined, name: Mark, color?: string): void {
  if (!element || typeof element.animate !== "function" || still()) return;
  const box = element.getBoundingClientRect();
  if (box.width === 0) return;

  const r = Math.min(box.width, box.height) / 2;
  const half = r + REACH;
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", `${-half} ${-half} ${half * 2} ${half * 2}`);
  svg.setAttribute("aria-hidden", "true");
  svg.dataset.mark = name;
  Object.assign(svg.style, {
    position: "fixed",
    left: "0",
    top: "0",
    width: `${half * 2}px`,
    height: `${half * 2}px`,
    overflow: "visible",
    zIndex: "95",
    pointerEvents: "none",
    color: color ?? (getComputedStyle(element).getPropertyValue("--app-accent") || "currentColor"),
  });
  const ms = MARKS[name](svg, r);
  // It goes where the element goes: a picked mood slides along as its row closes up.
  const follow = () => {
    if (element.isConnected) {
      const at = element.getBoundingClientRect();
      svg.style.translate = `${at.left + at.width / 2 - half}px ${at.top + at.height / 2 - half}px`;
    }
    if (svg.isConnected) requestAnimationFrame(follow);
  };
  document.body.append(svg);
  follow();
  setTimeout(() => svg.remove(), ms);
}

/** Green is "done" in every app. */
const DONE_COLOR = "var(--color-emerald-500)";
const STAR_COLOR = "var(--color-amber-500)";

/** A button whose star was lit or put out. `lit` is what it becomes. */
export function starred(button: Element, lit: boolean): void {
  const star = button.querySelector("svg");
  move(star, lit ? "star" : "shrink");
  if (lit) mark(star, "glints", STAR_COLOR);
}

/** Something ticked off, or opened again. `box` is the tick's own circle or square. */
export function ticked(box: Element | null | undefined, on: boolean): void {
  move(box, on ? "pop" : "shrink");
  if (on) mark(box, "ring", DONE_COLOR);
}

/** A mood picked. */
export function felt(dot: Element | null | undefined, color: string): void {
  move(dot, "pop");
  mark(dot, "halo", color);
}

/** An event logged: the stopwatch goes round once. */
export function logged(button: Element | null | undefined): void {
  const watch = button?.querySelector("svg");
  move(watch?.querySelector("[data-hand]"), "round");
  mark(watch, "lap");
}
