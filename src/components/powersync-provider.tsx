"use client"

import React, { useEffect, useState } from 'react';
import { PowerSyncContext } from '@powersync/react';
import { db, initLocal, connectCloud } from '@/lib/powersync/db';
import { preloadNotesList } from '@/hooks/use-notes';
import { logger } from '@/lib/shared/logger';
import { AppBootSkeleton } from '@/components/AppBootSkeleton';

export function PowerSyncProvider({ children }: { children: React.ReactNode }) {
  const [localReady, setLocalReady] = useState(false);

  useEffect(() => {
    // Ask the browser to keep local storage (SQLite + search index) from being
    // evicted under pressure. Best-effort; the search index rebuilds if wiped.
    navigator.storage?.persist?.().catch(() => {});

    // Phase 1: Open local DB (fast, ~50ms) → render UI with cached data
    initLocal()
      .then(() => {
        setLocalReady(true);
        // After the first screen has what it needs: they share one database.
        (window.requestIdleCallback ?? window.setTimeout)(() => {
          preloadNotesList().catch((err) => logger.warn("Reading the notes list ahead failed:", err));
        });
        // Phase 2: Connect to cloud in background — doesn't block UI
        connectCloud().catch((err) =>
          logger.error("PowerSync cloud connect failed:", err)
        );
      })
      .catch((err) => logger.error("Failed to initialize local DB:", err));
  }, []);

  // Render inside the context so the boot skeleton's chrome (SyncIndicator via
  // useStatus, AppHeader) works while the DB opens. Children mount only once
  // localReady, keeping the client-only subtree SSR-safe (see use-greeting.ts).
  return (
    <PowerSyncContext.Provider value={db}>
      {localReady ? (
        children
      ) : (
        // As tall as the shell it stands in for, so a skeleton that fills the
        // screen has one to fill, and one longer than it doesn't scroll.
        <div className="h-screen overflow-hidden">
          <AppBootSkeleton />
        </div>
      )}
    </PowerSyncContext.Provider>
  );
}
