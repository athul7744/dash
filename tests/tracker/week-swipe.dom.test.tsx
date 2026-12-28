import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WeekGridFrame } from "@/components/tracker/WeekGridFrame";

const onStep = vi.fn();
const at = (x: number, y: number) => ({ clientX: x, clientY: y });

function drag(target: HTMLElement, path: [number, number][]) {
  const points = path.map(([x, y]) => at(x, y));
  fireEvent.touchStart(target, { touches: [points[0]] });
  for (const point of points.slice(1)) fireEvent.touchMove(target, { touches: [point] });
  fireEvent.touchEnd(target, { touches: [], changedTouches: [points[points.length - 1]] });
}

describe("swiping the week", () => {
  beforeEach(() => {
    onStep.mockClear();
    render(
      <WeekGridFrame toolbar={<button type="button">Work</button>} onStep={onStep}>
        <p>hours</p>
        <p data-no-swipe="">painting</p>
        <p contentEditable suppressContentEditableWarning>writing</p>
      </WeekGridFrame>,
    );
  });

  it("goes on with a swipe to the left and back with one to the right", () => {
    drag(screen.getByText("hours"), [[300, 100], [250, 104], [200, 108]]);
    drag(screen.getByText("hours"), [[100, 100], [150, 104], [200, 108]]);
    expect(onStep.mock.calls).toEqual([[1], [-1]]);
  });

  it("leaves a scroll, a short drag, the brushes and a painted day alone", () => {
    // Up first and sideways later is still a scroll.
    drag(screen.getByText("hours"), [[300, 300], [296, 260], [150, 250]]);
    drag(screen.getByText("hours"), [[300, 100], [280, 100], [260, 100]]);
    drag(screen.getByText("Work"), [[300, 100], [200, 100]]);
    drag(screen.getByText("painting"), [[300, 100], [200, 100]]);
    drag(screen.getByText("writing"), [[300, 100], [200, 100]]);
    expect(onStep).not.toHaveBeenCalled();
    expect(screen.getByText("hours").parentElement!.style.transform).toBe("");
  });

  it("drops the swipe when a second finger lands", () => {
    const hours = screen.getByText("hours");
    fireEvent.touchStart(hours, { touches: [at(300, 100)] });
    fireEvent.touchMove(hours, { touches: [at(200, 100)] });
    fireEvent.touchStart(hours, { touches: [at(200, 100), at(100, 100)] });
    fireEvent.touchEnd(hours, { touches: [], changedTouches: [at(200, 100)] });
    expect(onStep).not.toHaveBeenCalled();
  });
});
