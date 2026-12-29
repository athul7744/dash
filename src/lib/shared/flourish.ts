"use client";

/**
 * The small movements that answer an action: a star spins, a tick throws off a few
 * squiggles, a painted hour squashes. Called from the handler, never from an effect,
 * so they mark what someone just did and stay quiet when saved data loads.
 *
 * They run on the browser's own animations rather than React state: nothing renders
 * again, a plain editor node can use them, and a burst outlives the row it came from.
 * They move `scale`, `rotate` and `translate`, which leaves `transform` to Motion.
 */

const still = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

const MOVES = {
  /** Something appeared or was picked. */
  pop: { ms: 380, frames: [{ scale: 0.6 }, { scale: 1.25, offset: 0.45 }, { scale: 0.94, offset: 0.72 }, { scale: 1 }] },
  /** Starred. */
  spin: { ms: 520, frames: [{ scale: 0.4, rotate: "-72deg" }, { scale: 1.4, rotate: "14deg", offset: 0.55 }, { scale: 0.95, rotate: "-6deg", offset: 0.78 }, { scale: 1, rotate: "0deg" }] },
  /** Put back the way it was. */
  shrink: { ms: 260, frames: [{ scale: 1 }, { scale: 0.7, offset: 0.45 }, { scale: 1 }] },
  /** A shake of the head. */
  wiggle: { ms: 420, frames: [{ rotate: "0deg" }, { rotate: "-16deg" }, { rotate: "12deg" }, { rotate: "-7deg" }, { rotate: "0deg" }] },
  /** Glad: a jump that squashes on landing. */
  hop: { ms: 560, frames: [{ translate: "0 0", scale: "1.12 0.86" }, { translate: "0 -9px", scale: "0.94 1.08", offset: 0.35 }, { translate: "0 0", scale: "1.1 0.9", offset: 0.62 }, { translate: "0 -2px", scale: "1 1", offset: 0.82 }, { translate: "0 0", scale: "1 1" }] },
  /** Low: it sinks and tilts. */
  droop: { ms: 760, frames: [{ translate: "0 0", rotate: "0deg" }, { translate: "0 4px", rotate: "-9deg", offset: 0.4 }, { translate: "0 4px", rotate: "-7deg", offset: 0.65 }, { translate: "0 0", rotate: "0deg" }] },
  /** Neither: it rocks from side to side. */
  sway: { ms: 620, frames: [{ translate: "0 0", rotate: "0deg" }, { translate: "-3px 0", rotate: "-10deg" }, { translate: "3px 0", rotate: "10deg" }, { translate: "0 0", rotate: "0deg" }] },
  /** Another one, picked at random. */
  tumble: { ms: 480, frames: [{ rotate: "0deg", scale: 1 }, { rotate: "200deg", scale: 1.25, offset: 0.55 }, { rotate: "360deg", scale: 1 }] },
  /** An hour painted. */
  paint: { ms: 320, frames: [{ scale: "0.86 0.7" }, { scale: "1.05 1.12", offset: 0.5 }, { scale: "1 1" }] },
  /** Rubbing out. */
  rub: { ms: 460, frames: [{ translate: "0 0", rotate: "0deg" }, { translate: "-4px 1px", rotate: "-12deg" }, { translate: "4px -1px", rotate: "6deg" }, { translate: "-3px 1px", rotate: "-8deg" }, { translate: "0 0", rotate: "0deg" }] },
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
export function moveEach(row: Element | null | undefined, name: Move, step = 45): void {
  [...(row?.children ?? [])].forEach((child, i) => move(child, name, i * step));
}

const SVG = "http://www.w3.org/2000/svg";
const BURST_MS = 620;
/** Around the clock: a squiggle, a dot, a dash… Angles are uneven on purpose. */
const MARKS = [
  { at: -92, kind: "squiggle" }, { at: -48, kind: "dot" }, { at: -14, kind: "dash" }, { at: 34, kind: "squiggle" },
  { at: 82, kind: "dot" }, { at: 128, kind: "dash" }, { at: 171, kind: "squiggle" }, { at: 219, kind: "dot" },
] as const;

/**
 * Squiggles, dots and dashes thrown off an element's middle. Drawn on the page's body,
 * so a card can't clip them. `color` is any CSS colour; the app's accent without one.
 */
export function burst(element: Element | null | undefined, { color, size = 1 }: { color?: string; size?: number } = {}): void {
  if (!element || typeof element.animate !== "function" || still()) return;
  const box = element.getBoundingClientRect();
  if (box.width === 0) return;

  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "-48 -48 96 96");
  svg.setAttribute("aria-hidden", "true");
  svg.dataset.burst = "";
  const px = 96 * size;
  Object.assign(svg.style, {
    position: "fixed",
    left: `${box.left + box.width / 2 - px / 2}px`,
    top: `${box.top + box.height / 2 - px / 2}px`,
    width: `${px}px`,
    height: `${px}px`,
    zIndex: "95",
    pointerEvents: "none",
    color: color ?? (getComputedStyle(element).getPropertyValue("--app-accent") || "currentColor"),
  });

  const turn = Math.random() * 30 - 15;
  for (const { at, kind } of MARKS) {
    const arm = document.createElementNS(SVG, "g");
    arm.setAttribute("transform", `rotate(${at + turn})`);
    if (kind === "dot") {
      const dot = document.createElementNS(SVG, "circle");
      dot.setAttribute("r", "2.4");
      dot.setAttribute("fill", "currentColor");
      arm.append(dot);
      dot.animate([{ transform: "translateX(14px) scale(0)" }, { transform: "translateX(29px) scale(1)", offset: 0.5 }, { transform: "translateX(37px) scale(0)" }], { duration: BURST_MS, easing: "ease-out", fill: "both" });
    } else {
      const line = document.createElementNS(SVG, "path");
      line.setAttribute("d", kind === "squiggle" ? "M20 0q2.5-5 5 0t5 0t5 0t5 0" : "M23 0H33");
      line.setAttribute("fill", "none");
      line.setAttribute("stroke", "currentColor");
      line.setAttribute("stroke-width", "2.4");
      line.setAttribute("stroke-linecap", "round");
      line.setAttribute("pathLength", "1");
      // A hidden round cap would still show as a dot, hence the fade at each end.
      line.setAttribute("stroke-dasharray", "1 2");
      arm.append(line);
      line.animate([{ strokeDashoffset: 1, opacity: 0 }, { opacity: 1, offset: 0.12 }, { strokeDashoffset: 0, opacity: 1, offset: 0.5 }, { strokeDashoffset: -1, opacity: 0 }], { duration: BURST_MS, easing: "ease-out", fill: "both" });
    }
    svg.append(arm);
  }
  document.body.append(svg);
  setTimeout(() => svg.remove(), BURST_MS);
}

/** Green is "done" in every app. */
export const DONE_COLOR = "var(--color-emerald-500)";
const STAR_COLOR = "var(--color-amber-500)";

/** A button whose star was lit or put out. `lit` is what it becomes. */
export function starred(button: Element, lit: boolean): void {
  move(button.querySelector("svg"), lit ? "spin" : "shrink");
  if (lit) burst(button, { color: STAR_COLOR, size: 0.8 });
}

/** A small square checkbox, ticked or cleared. */
export function tickedBox(box: Element, on: boolean): void {
  move(box, on ? "pop" : "shrink");
  if (on) burst(box, { color: DONE_COLOR, size: 0.65 });
}
