import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { KeyboardInset } from "@/components/shell/KeyboardInset";

const inset = () => document.documentElement.style.getPropertyValue("--keyboard-inset");

afterEach(() => vi.unstubAllGlobals());

describe("KeyboardInset", () => {
  it("measures what the keyboard covers and ignores a zoomed page", () => {
    const viewport = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1 });
    vi.stubGlobal("visualViewport", viewport);
    render(<KeyboardInset />);
    expect(inset()).toBe("0px");

    viewport.height = window.innerHeight - 300;
    act(() => void viewport.dispatchEvent(new Event("resize")));
    expect(inset()).toBe("300px");

    viewport.scale = 2;
    act(() => void viewport.dispatchEvent(new Event("resize")));
    expect(inset()).toBe("0px");
  });
});

describe("while a keyboard is up", () => {
  const FULL = 800;
  const isOpen = () => document.documentElement.hasAttribute("data-keyboard");
  const rect = (top: number, bottom: number) => () => ({ top, bottom, height: bottom - top, left: 0, right: 300, width: 300, x: 0, y: top, toJSON: () => ({}) });

  /** A page `FULL` tall with a field near its foot, and a keyboard that takes `by` off it. */
  function setUp({ room, type = "text" }: { room: number; type?: string }) {
    vi.useFakeTimers();
    vi.stubGlobal("innerHeight", FULL);
    const viewport = Object.assign(new EventTarget(), { height: FULL, offsetTop: 0, scale: 1 });
    vi.stubGlobal("visualViewport", viewport);
    const { container } = render(
      <>
        <KeyboardInset />
        <div style={{ overflowY: "auto" }}>
          <input type={type} />
        </div>
      </>,
    );
    const scroller = container.querySelector("div")!;
    const field = container.querySelector("input")!;
    scroller.getBoundingClientRect = rect(60, FULL);
    // Where the field sits in the page, which scrolling moves up.
    const place = { top: 700 };
    field.getBoundingClientRect = () => rect(place.top - scroller.scrollTop, place.top + 40 - scroller.scrollTop)();
    Object.defineProperty(scroller, "clientHeight", { value: 740 });
    Object.defineProperty(scroller, "scrollHeight", { value: 740 + room });
    /** `shrinks`: Android makes the page shorter; a browser covers it. */
    const keyboard = (by: number, shrinks: boolean) => {
      if (shrinks) vi.stubGlobal("innerHeight", FULL - by);
      viewport.height = FULL - by;
      act(() => {
        viewport.dispatchEvent(new Event("resize"));
        vi.advanceTimersByTime(500);
      });
    };
    return { scroller, field, keyboard, place };
  }

  afterEach(() => vi.useRealTimers());

  it.each([true, false])("says so and scrolls the field above it (page made shorter: %s)", (shrinks) => {
    const { scroller, field, keyboard } = setUp({ room: 1000 });
    act(() => field.focus());
    expect(isOpen()).toBe(false);
    keyboard(300, shrinks);
    expect(isOpen()).toBe(true);
    // The field ends at 740 and the keyboard starts at 500, with 20 between them.
    expect(scroller.scrollTop).toBe(260);
    keyboard(0, shrinks);
    if (shrinks) vi.stubGlobal("innerHeight", FULL);
    keyboard(0, false);
    expect(isOpen()).toBe(false);
  });

  it("lends a short page the room to scroll, and takes it back", () => {
    const { scroller, field, keyboard } = setUp({ room: 0 });
    act(() => field.focus());
    keyboard(300, false);
    expect(scroller.style.paddingBottom).toBe("260px");
    keyboard(0, false);
    expect(scroller.style.paddingBottom).toBe("");
  });

  it("keeps the caret above a note's tools as it moves down", () => {
    const { scroller, field, keyboard, place } = setUp({ room: 1000 });
    render(<div data-slot="app-bar" />).container.firstElementChild!.getBoundingClientRect = rect(436, 492);
    act(() => field.focus());
    keyboard(300, true);
    // 20 clear of tools 56 tall that float 8 above the keyboard.
    expect(scroller.scrollTop).toBe(740 - (436 - 20));

    place.top += 30;
    act(() => void document.dispatchEvent(new Event("selectionchange")));
    expect(scroller.scrollTop).toBe(770 - (436 - 20));
  });

  it("is not fooled by a browser's own bar, or by a control that takes no typing", () => {
    const first = setUp({ room: 1000 });
    act(() => first.field.focus());
    first.keyboard(60, false);
    expect(isOpen()).toBe(false);

    const box = setUp({ room: 1000, type: "checkbox" });
    act(() => box.field.focus());
    box.keyboard(300, false);
    expect(isOpen()).toBe(false);
  });
});
