"use client";

import { useEffect } from "react";

/**
 * Publishes how much of the window the on-screen keyboard covers, as
 * `--keyboard-inset`. A phone browser slides the keyboard over the page without
 * resizing it, so anything fixed to the bottom edge would end up underneath.
 */
export function KeyboardInset() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      // Zooming in shrinks the viewport too, and that is not a keyboard.
      const inset = viewport.scale > 1.01 ? 0 : Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      document.documentElement.style.setProperty("--keyboard-inset", `${Math.round(inset)}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);

  return null;
}
