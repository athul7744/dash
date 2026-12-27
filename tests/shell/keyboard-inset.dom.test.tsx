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
