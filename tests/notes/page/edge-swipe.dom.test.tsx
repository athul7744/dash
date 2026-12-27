/// <reference types="vitest/globals" />

/** Swipes from the screen's sides open the drawer and the outline, but only its own swipes. */

import { createPortal } from "react-dom";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { useEdgeSwipe } from "@/hooks/use-edge-swipe";

afterEach(cleanup);

const onSwipeLeft = vi.fn();
const onSwipeRight = vi.fn();

function Screen() {
  const { handleTouchStart, handleTouchEnd } = useEdgeSwipe(true, { onSwipeLeft, onSwipeRight });
  return (
    <div onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
      <p>text</p>
      <div data-no-edge-swipe><p>graph</p></div>
      {createPortal(<p>sheet</p>, document.body)}
    </div>
  );
}

function swipe(on: string, from: number, to: number) {
  const element = screen.getByText(on);
  fireEvent.touchStart(element, { touches: [{ clientX: from, clientY: 300 }] });
  fireEvent.touchEnd(element, { changedTouches: [{ clientX: to, clientY: 300 }] });
}

describe("useEdgeSwipe", () => {
  it("answers a swipe on the screen, and not one on a graph or in a sheet", () => {
    render(<Screen />);
    for (const on of ["graph", "sheet"]) {
      swipe(on, 10, 200);
      swipe(on, window.innerWidth - 10, window.innerWidth - 200);
    }
    expect(onSwipeLeft).not.toHaveBeenCalled();
    expect(onSwipeRight).not.toHaveBeenCalled();
    swipe("text", 10, 200);
    swipe("text", window.innerWidth - 10, window.innerWidth - 200);
    expect(onSwipeLeft).toHaveBeenCalledOnce();
    expect(onSwipeRight).toHaveBeenCalledOnce();
  });
});
