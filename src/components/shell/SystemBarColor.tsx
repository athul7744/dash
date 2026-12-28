"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";

/**
 * Gives a phone's status bar the colour of the element this is put in, so the bar
 * and the page read as one. Browsers take the first `theme-color` in the head that
 * applies, so the newest on screen wins, and ahead of the ones in the layout's
 * `viewport`, which only know the phone's own theme.
 */
export function SystemBarColor({ media }: { media?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    if (media) meta.setAttribute("media", media);
    // The theme's class reaches the page after this runs.
    const frame = requestAnimationFrame(() => {
      if (!ref.current?.parentElement) return;
      meta.content = getComputedStyle(ref.current.parentElement).backgroundColor;
      document.head.prepend(meta);
    });
    return () => {
      cancelAnimationFrame(frame);
      meta.remove();
    };
  }, [resolvedTheme, media]);

  return <span ref={ref} hidden />;
}
