"use client";

import { useCallback, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();

function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

/**
 * One of a fixed set of options, remembered on this device: a list's layout, say.
 * A stored value that isn't an option reads as `fallback`. `useSyncExternalStore`
 * keeps the hydration snapshot at the fallback and every user of a key in step.
 */
export function useStoredChoice<T extends string>(key: string, options: readonly { value: T }[], fallback: T) {
  const read = () => {
    const stored = localStorage.getItem(key);
    return options.find((option) => option.value === stored)?.value ?? fallback;
  };
  const value = useSyncExternalStore(subscribe, read, () => fallback);

  const setValue = useCallback(
    (next: T) => {
      try {
        localStorage.setItem(key, next);
      } catch {
        /* storage can be full or blocked */
      }
      listeners.forEach((listener) => listener());
    },
    [key],
  );

  return [value, setValue] as const;
}
