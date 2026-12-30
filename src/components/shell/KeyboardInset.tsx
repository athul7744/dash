"use client";

import { useEffect } from "react";

/** Less than this is a browser's own bar coming or going, not a keyboard. */
const KEYBOARD_MIN_PX = 120;
/** Kept between the field and the keyboard. */
const GAP_PX = 20;
/** A keyboard slides in over several resizes; the field moves once they are over. */
const SETTLE_MS = 120;

const NOT_TYPED_IN = new Set(["button", "checkbox", "color", "date", "datetime-local", "file", "image", "month", "radio", "range", "reset", "submit", "time", "week"]);

function typingIn(): HTMLElement | null {
  const field = document.activeElement;
  if (field instanceof HTMLTextAreaElement) return field;
  if (field instanceof HTMLInputElement) return NOT_TYPED_IN.has(field.type) ? null : field;
  return field instanceof HTMLElement && (field.isContentEditable || field.getAttribute("contenteditable") === "true") ? field : null;
}

/** Where the typing is: the caret in a long text, else the whole field. */
function typedAt(field: HTMLElement): DOMRect {
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) return field.getBoundingClientRect();
  const selection = window.getSelection();
  if (selection?.rangeCount) {
    const range = selection.getRangeAt(0);
    const caret = range.getBoundingClientRect?.();
    if (caret?.height) return caret;
    // An empty line has no box of its own.
    const line = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
    if (line && field.contains(line) && line !== field) return line.getBoundingClientRect();
  }
  return field.getBoundingClientRect();
}

function scrollerOf(field: HTMLElement): HTMLElement | null {
  for (let node = field.parentElement; node; node = node.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
  }
  return null;
}

/**
 * What an on-screen keyboard changes, for the whole app:
 *
 * - `--keyboard-inset`: how much of the window it covers. A phone browser slides it
 *   over the page without resizing it, so anything fixed to the bottom edge would
 *   end up underneath. A browser that makes the page shorter instead leaves it 0.
 * - `data-keyboard` on `<html>` while it is up, which hides `[data-keyboard-away]`:
 *   the floating buttons and app links, of no use while typing.
 * - The field being typed in is scrolled above it.
 */
export function KeyboardInset() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    let width = 0;
    let tallest = 0;
    let open = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Room lent to a list too short to scroll its last field up.
    let lent: { scroller: HTMLElement; before: string } | null = null;

    const giveBack = () => {
      if (lent) lent.scroller.style.paddingBottom = lent.before;
      lent = null;
    };

    const reveal = () => {
      const field = open ? typingIn() : null;
      if (!field) return;
      const at = typedAt(field);
      const tools = document.querySelector('[data-slot="app-bar"]:not([data-keyboard-away])')?.getBoundingClientRect();
      // Hidden on a wide screen, where it has no height.
      const bottom = (tools?.height ? tools.top : viewport.offsetTop + viewport.height) - GAP_PX;
      // This runs on every move of the caret, and most stay in view: look further only for one that doesn't.
      if (at.bottom <= bottom) return;
      const scroller = scrollerOf(field);
      if (!scroller) return;
      const top = Math.max(viewport.offsetTop, scroller.getBoundingClientRect().top) + GAP_PX;
      // Up to clear the keyboard, but never so far that the top of the field is lost.
      const by = Math.min(at.bottom - bottom, at.top - top);
      if (by <= 0) return;
      const short = by - (scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop);
      if (short > 0) {
        if (lent?.scroller !== scroller) {
          giveBack();
          lent = { scroller, before: scroller.style.paddingBottom };
        }
        scroller.style.paddingBottom = `${(parseFloat(getComputedStyle(scroller).paddingBottom) || 0) + short}px`;
      }
      scroller.scrollTop += by;
    };

    const update = () => {
      // Zooming in shrinks the viewport too, and that is not a keyboard.
      const inset = viewport.scale > 1.01 ? 0 : Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      root.style.setProperty("--keyboard-inset", `${Math.round(inset)}px`);
      if (window.innerWidth !== width) {
        // Turned on its side: the old height says nothing about this one.
        width = window.innerWidth;
        tallest = 0;
      }
      tallest = Math.max(tallest, window.innerHeight);
      open = inset + tallest - window.innerHeight > KEYBOARD_MIN_PX && typingIn() !== null;
      root.toggleAttribute("data-keyboard", open);
      if (!open) giveBack();
    };
    const settle = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        update();
        reveal();
      }, SETTLE_MS);
    };
    // The editor scrolls its caret to the edge of the page, which is behind a note's tools.
    const caretMoved = () => {
      if (open && window.getSelection()?.isCollapsed) reveal();
    };
    const resized = () => {
      update();
      settle();
    };

    update();
    viewport.addEventListener("resize", resized);
    viewport.addEventListener("scroll", update);
    document.addEventListener("focusin", settle);
    document.addEventListener("focusout", settle);
    document.addEventListener("selectionchange", caretMoved);
    return () => {
      clearTimeout(timer);
      giveBack();
      root.removeAttribute("data-keyboard");
      viewport.removeEventListener("resize", resized);
      viewport.removeEventListener("scroll", update);
      document.removeEventListener("focusin", settle);
      document.removeEventListener("focusout", settle);
      document.removeEventListener("selectionchange", caretMoved);
    };
  }, []);

  return null;
}
