"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Lets a list be as it was when someone comes back to it from one of its items: what was
 * searched, and what was at the top of the screen. Opened any other way it starts afresh.
 */

/** Where the last Back or Forward led, until a screen there has read it. */
let cameBackTo: string | null = null;
if (typeof window !== "undefined") window.addEventListener("popstate", () => { cameBackTo = window.location.pathname; });

const kept = new Map<string, unknown>();
const recall = <T,>(key: string): T | undefined => (typeof window !== "undefined" && cameBackTo === window.location.pathname ? (kept.get(key) as T | undefined) : undefined);

/** `useState`, for a value that is still there on coming back. */
export function useKeptOnBack<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => recall<T>(key) ?? initial);
  useEffect(() => {
    kept.set(key, value);
    cameBackTo = null;
  }, [key, value]);
  return [value, setValue] as const;
}

interface Place {
  id: string;
  /** How far down the screen it was. */
  top: number;
}

/** How long the list is held in place while its tags and pictures arrive. */
const HOLD_MS = 2000;

const SCROLLER = "[data-note-scroller], main";
const ITEM = "[data-place], .note-block";
const idOf = (item: HTMLElement) => item.dataset.place ?? item.dataset.blockId ?? "";

/** How far down `main` something is, less what is scrolled. A transform, such as the screen sliding in, doesn't count. */
function topIn(main: HTMLElement, el: HTMLElement) {
  let top = -main.scrollTop;
  for (let at: HTMLElement | null = el; at && at !== main; at = at.offsetParent as HTMLElement | null) top += at.offsetTop;
  return top;
}

/**
 * Keeps the list's place by what was at the top, not by a distance: items off the screen
 * have only a guessed height. Each item's element carries `data-place` with its id.
 * A note's blocks are known by theirs. `shown` changes when the items do. The screen
 * scrolls inside `<main>`, a note inside its own box.
 */
export function usePlaceOnBack(key: string, shown: unknown) {
  const list = useRef<HTMLDivElement | null>(null);
  const [wanted, setWanted] = useState(() => recall<Place>(key));

  useEffect(() => { cameBackTo = null; }, []);

  // Held until the list settles or someone moves it themselves.
  useEffect(() => {
    if (!wanted) return;
    const letGo = () => setWanted(undefined);
    const timer = setTimeout(letGo, HOLD_MS);
    const moves = ["pointerdown", "wheel", "keydown"] as const;
    for (const move of moves) window.addEventListener(move, letGo, { passive: true });
    return () => {
      clearTimeout(timer);
      for (const move of moves) window.removeEventListener(move, letGo);
    };
  }, [wanted]);

  useLayoutEffect(() => {
    const main = list.current?.closest<HTMLElement>(SCROLLER);
    if (!wanted || !list.current || !main) return;
    const hold = () => {
      const item = [...(list.current?.querySelectorAll<HTMLElement>(ITEM) ?? [])].find((el) => idOf(el) === wanted.id);
      if (item) main.scrollTop += topIn(main, item) - wanted.top;
    };
    hold();
    const observer = new ResizeObserver(hold);
    observer.observe(list.current);
    return () => observer.disconnect();
  }, [shown, wanted]);

  // As the screen goes, while its items can still be measured.
  useLayoutEffect(
    () => () => {
      const main = list.current?.closest<HTMLElement>(SCROLLER);
      const items = main ? [...list.current!.querySelectorAll<HTMLElement>(ITEM)] : [];
      const first = items.find((item) => topIn(main!, item) + item.offsetHeight > 0);
      if (first) kept.set(key, { id: idOf(first), top: topIn(main!, first) } satisfies Place);
      else kept.delete(key);
    },
    [key],
  );

  return list;
}
