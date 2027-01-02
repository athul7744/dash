"use client";

import { FolderPlus } from "lucide-react";

import { AppHeader } from "@/components/AppHeader";
import { NoteScreenSkeleton, NotesGraphControlsSkeleton, NotesGraphSkeleton, NotesListBarSkeleton, NotesOverviewSkeleton } from "@/components/notes/NotesPageSkeleton";
import { MainButton } from "@/components/shell/MainButton";
import { Skeleton } from "@/components/ui/skeleton";
import { getApp } from "@/lib/shared/apps";
import { graphApp } from "@/lib/shared/destinations";

const notesApp = getApp("notes");
const NEW_NOTE = { label: "New note", onClick: () => {}, disabled: true };

/**
 * The notes and graph screens while they load. Used by the route `loading.tsx`
 * and by the cold-start skeleton, which read the address to pick the `mode`.
 */
export function NotesLoadingSkeleton({ mode = "overview" }: { mode?: "overview" | "editor" | "graph" }) {
  return (
    <div className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-background">
      {mode === "overview" ? (
        <>
          <AppHeader app={notesApp} mainAction={{ ...NEW_NOTE, side: { label: "New folder", icon: FolderPlus, onClick: () => {}, disabled: true } }}>
            <NotesListBarSkeleton />
          </AppHeader>
          <main className="flex-1 overflow-hidden px-4 pt-2.5 sm:px-6 sm:pt-4">
            <div className="mx-auto max-w-7xl">
              <NotesOverviewSkeleton />
            </div>
          </main>
        </>
      ) : mode === "editor" ? (
        <>
          <AppHeader app={notesApp} phoneTitle="none" actions={<MainButton action={NEW_NOTE} placement="desktop" />} phoneTools={<Skeleton className="mx-4 h-5 flex-1" />} />
          <NoteScreenSkeleton />
        </>
      ) : (
        <>
          <AppHeader app={graphApp} back="/notes">
            <NotesGraphControlsSkeleton />
          </AppHeader>
          <NotesGraphSkeleton />
        </>
      )}
    </div>
  );
}
