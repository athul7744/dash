"use client";

import { useEffect } from "react";

/**
 * Focus rings are for finding your way with the Tab key. The browser also draws them after
 * a tap when a text field had the focus before it, so `globals.css` shows them only while
 * the page is marked as moved through by keyboard. Renders nothing.
 */
export function FocusRings() {
  useEffect(() => {
    const root = document.documentElement;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Tab") root.dataset.keyboard = "";
    };
    const onPointer = () => delete root.dataset.keyboard;
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPointer, true);
      onPointer();
    };
  }, []);
  return null;
}
