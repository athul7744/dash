import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** What `useSwipeAction` does around the swipe itself; tasks-ui covers it on the card. */

const h = vi.hoisted(() => ({ reduce: false }));
vi.mock("motion/react", async (load) => ({ ...(await load<object>()), useReducedMotion: () => h.reduce }));

import { useSwipeAction } from "@/hooks/use-swipe-action";

const onSwipe = vi.fn();
const onPress = vi.fn();

function Card() {
  const swipe = useSwipeAction(true, onSwipe);
  return (
    <div data-testid="card" data-swiping={swipe.swiping} {...swipe.handlers}>
      <span onClick={onPress}>text</span>
      <button type="button" onClick={onPress}>Complete</button>
      <input aria-label="Link" />
      <div data-no-swipe>subtasks</div>
      <div contentEditable suppressContentEditableWarning tabIndex={0} data-testid="title">title</div>
    </div>
  );
}

const realMatchMedia = window.matchMedia;
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  h.reduce = false;
  window.matchMedia = ((q: string) => ({ ...realMatchMedia(q), matches: q.includes("max-width") })) as typeof window.matchMedia;
  render(<Card />);
});
afterEach(() => {
  vi.useRealTimers();
  window.matchMedia = realMatchMedia;
});

const touch = (clientX: number, pointerId = 1) => ({ pointerId, pointerType: "touch", clientX, clientY: 0 });
function swipe(el: Element, to = 130) {
  fireEvent.pointerDown(el, touch(0));
  fireEvent.pointerMove(el, touch(to));
  fireEvent.pointerUp(el, touch(to));
}

it("springs back when let go early", () => {
  swipe(screen.getByText("text"), 60);
  // Still on its way.
  expect(screen.getByTestId("card").dataset.swiping).toBe("true");
});

it("doesn't spring under reduced motion", () => {
  h.reduce = true;
  // The setting is read as the card renders.
  act(() => { fireEvent.pointerDown(screen.getByText("text"), touch(0)); fireEvent.pointerMove(screen.getByText("text"), touch(60)); });
  expect(screen.getByTestId("card").dataset.swiping).toBe("true");
  fireEvent.pointerUp(screen.getByText("text"), touch(60));
  expect(screen.getByTestId("card").dataset.swiping).toBe("false");
  expect(onSwipe).not.toHaveBeenCalled();
});

it("starts on a title, unless it is being edited", () => {
  const title = screen.getByTestId("title");
  swipe(title);
  expect(onSwipe).toHaveBeenCalledTimes(1);
  title.focus();
  swipe(title);
  expect(onSwipe).toHaveBeenCalledTimes(1);
});

it("starts on a button without pressing it", () => {
  const button = screen.getByRole("button");
  swipe(button);
  fireEvent.click(button);
  expect(onSwipe).toHaveBeenCalledTimes(1);
  expect(onPress).not.toHaveBeenCalled();
});

it("leaves a field, and what opts out, alone", () => {
  swipe(screen.getByLabelText("Link"));
  swipe(screen.getByText("subtasks"));
  expect(onSwipe).not.toHaveBeenCalled();
});

it("doesn't press what is under the finger, and lets the next press through", () => {
  const text = screen.getByText("text");
  swipe(text, 60);
  fireEvent.click(text);
  expect(onPress).not.toHaveBeenCalled();

  swipe(text, 60);
  vi.advanceTimersByTime(400);
  // No finger this time: a screen reader presses without one.
  fireEvent.click(text);
  expect(onPress).toHaveBeenCalledTimes(1);
});

it("gives up on a second finger", () => {
  const text = screen.getByText("text");
  fireEvent.pointerDown(text, touch(0));
  fireEvent.pointerMove(text, touch(130));
  fireEvent.pointerDown(text, touch(50, 2));
  fireEvent.pointerUp(text, touch(130));
  fireEvent.pointerMove(text, touch(200, 2));
  fireEvent.pointerUp(text, touch(200, 2));
  expect(onSwipe).not.toHaveBeenCalled();
});

it("starts afresh after a touch that lifted off the card", () => {
  const text = screen.getByText("text");
  // Too short to be anything yet, and its end goes to whatever it lifted over.
  fireEvent.pointerDown(text, { ...touch(0), isPrimary: true });
  fireEvent.pointerDown(text, { ...touch(0, 2), isPrimary: true });
  fireEvent.pointerMove(text, touch(130, 2));
  fireEvent.pointerUp(text, touch(130, 2));
  expect(onSwipe).toHaveBeenCalledTimes(1);
});

it("settles, though the next touch came before it was back", async () => {
  swipe(screen.getByText("text"), 60);
  fireEvent.pointerDown(screen.getByText("text"), touch(0));
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
  expect(screen.getByTestId("card").dataset.swiping).toBe("false");
});
