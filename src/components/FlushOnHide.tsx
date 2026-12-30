"use client";

/**
 * Writes what's still in memory the moment the app goes away.
 *
 * Edits are debounced before they reach SQLite — a second for a field, longer
 * for a note's body — so at any instant the newest keystrokes exist only in a
 * pending timer. Something has to land them when the app stops being visible.
 *
 * `beforeunload` alone is not that something. It fires when a *tab* is closed, which
 * is not how an installed app ends: a phone backgrounds it and the OS reclaims
 * it later, with no unload of any kind, and iOS standalone barely fires the
 * event at all. Anything relying on it loses whatever was mid-debounce, which
 * reads as "my offline edits vanished" — the loss happened on the way out, not
 * on the way back.
 *
 * A tab closed or reloaded on a desktop is the other case. The page is gone before
 * SQLite answers, so there `beforeunload` starts the save and has the browser ask
 * first. It asks only when something is unsaved.
 *
 * `visibilitychange → hidden` is the last event the platform guarantees, and
 * `pagehide` covers the back/forward cache. Both are idempotent here: flushing
 * with nothing pending does nothing.
 *
 * Mounted once, below PowerSync so the database exists. Renders nothing.
 */

import { useEffect } from "react";

import { leaveApp } from "@/lib/encryption/session";
import { flushAllBlockDocumentPersisters, hasUnsavedBlockEdits } from "@/lib/notes/editor/block-persister";
import { flushLockedNotes, hasUnsavedLockedNotes } from "@/lib/notes/locked/open-note";
import { flushForPause, hasPendingWrites } from "@/lib/shared/debounced-update";

export function FlushOnHide() {
  useEffect(() => {
    const flush = () => {
      // The editors' own persisters are separate from the field-level queue, and
      // a note's body lives in the first — so both, always.
      void flushAllBlockDocumentPersisters();
      void flushLockedNotes();
      void flushForPause();
    };

    const onVisibility = () => {
      if (document.visibilityState !== "hidden") return;
      // Titles and other single fields save when they lose the focus, so take it. Only on
      // a phone: on a desktop this is a switch of tabs, and coming back should find the caret.
      const field = document.activeElement;
      const isPhone = window.matchMedia?.("(pointer: coarse)").matches;
      if (isPhone && field instanceof HTMLElement && (field.matches("input, textarea") || field.closest(".ref-field"))) field.blur();
      flush();
      // Whoever picks the phone up next shouldn't find a locked note open. It saves first.
      if (isPhone) void leaveApp();
    };

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasPendingWrites() && !hasUnsavedBlockEdits() && !hasUnsavedLockedNotes()) return;
      flush();
      event.preventDefault();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", onBeforeUnload);
      // Unmounting is the app going away in every sense that matters here.
      flush();
    };
  }, []);

  return null;
}
