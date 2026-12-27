"use client";

import { useCallback, useSyncExternalStore } from "react";

import { popToEntry, stepTo, type PageNavEntry } from "@/lib/notes/page-nav-stack";
export type { PageNavEntry } from "@/lib/notes/page-nav-stack";

const STORAGE_KEY = "notes-nav-stack";
/** The page the stored trail leads to. */
const CURRENT_KEY = "notes-nav-current";

let stack: PageNavEntry[] = [];
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function loadFromSession() {
  if (typeof sessionStorage === "undefined") return;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    // Trails stored by an earlier build began with the list itself.
    if (raw) stack = (JSON.parse(raw) as PageNavEntry[]).filter((entry) => entry.pageId !== "__overview__");
  } catch { /* ignore */ }
}

function persistToSession() {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(stack));
  } catch { /* ignore */ }
}

loadFromSession();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function getSnapshot() {
  return stack;
}

function getServerSnapshot(): PageNavEntry[] {
  return [];
}

export function usePageNavStack() {
  const currentStack = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  /** Go from one page to another: extends the trail, or shortens it to a page already on it. */
  const step = useCallback((from: PageNavEntry | null, toId: string) => {
    stack = stepTo(stack, from, toId);
    persistToSession();
    emit();
  }, []);

  const popTo = useCallback((pageId: string): PageNavEntry | undefined => {
    const result = popToEntry(stack, pageId);
    if (result.stack === stack) return undefined;
    stack = result.stack;
    persistToSession();
    emit();
    return result.target;
  }, []);

  const clear = useCallback(() => {
    if (stack.length === 0) return;
    stack = [];
    persistToSession();
    emit();
  }, []);

  /**
   * Note which page is open, and say which one was. Kept with the trail so that
   * arriving at another page from outside notes doesn't inherit an old trail.
   */
  const arrive = useCallback((pageId: string | null): string | null => {
    try {
      const previous = sessionStorage.getItem(CURRENT_KEY);
      if (pageId) sessionStorage.setItem(CURRENT_KEY, pageId);
      else sessionStorage.removeItem(CURRENT_KEY);
      return previous;
    } catch {
      return null;
    }
  }, []);

  return { stack: currentStack, step, popTo, clear, arrive };
}
