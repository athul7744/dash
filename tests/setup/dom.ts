import type { ReactNode } from "react";
import { MotionGlobalConfig } from "motion/react";
import { vi } from "vitest";

// Next ships the React build that has it; the one installed for tests does not.
vi.mock("react", async (original) => ({ ...(await original<object>()), ViewTransition: ({ children }: { children: ReactNode }) => children }));

/**
 * jsdom setup shared by the DOM test project. jsdom does not implement
 * `window.matchMedia`, which Motion's `useReducedMotion()` calls — stub it so
 * components that animate can mount under test. Defaults to "no preference"
 * (motion enabled); individual tests can override `matchMedia` if needed.
 */

// Make Motion resolve animations instantly under test: jsdom never advances the
// frameloop, so AnimatePresence exits would otherwise linger and keep exiting
// nodes mounted. Skipping animations lets enter/exit complete synchronously.
MotionGlobalConfig.skipAnimations = true;

if (typeof window !== "undefined" && !window.matchMedia) {
  window.matchMedia = (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
}

// jsdom implements neither ResizeObserver nor IntersectionObserver, and a fair
// number of components observe their container (the year pins, the tag strips).
// A no-op is the right stub: these tests drive layout measurements themselves.
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

if (typeof globalThis.IntersectionObserver === "undefined") {
  globalThis.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
    root = null;
    rootMargin = "";
    thresholds = [];
  } as unknown as typeof IntersectionObserver;
}

// jsdom has no PointerEvent, so a fired pointer event would arrive without its
// coordinates and every drag would measure NaN.
if (typeof globalThis.PointerEvent === "undefined") {
  globalThis.PointerEvent = class extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    readonly isPrimary: boolean | undefined;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? "mouse";
      this.isPrimary = init.isPrimary;
    }
  } as unknown as typeof PointerEvent;
}
