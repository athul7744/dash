import type { Metadata } from "next";

import { NotesWorkspace } from "@/components/notes/page/NotesWorkspace";

export const metadata: Metadata = {
  title: "Notes | Dash.",
  icons: { icon: "/icon-notes.svg" },
};

/**
 * The notes shell lives here, not in the page, so it persists across
 * `[[...slug]]` surface changes (overview / note) — the route loading
 * boundary only wraps `children` (a null page), so the rail never flashes.
 *
 * No `<Suspense>` here: on a first visit it would show its empty fallback, a blank screen.
 * Without one, the last screen or the app's own loading screen shows until this one is ready.
 */
export default function NotesLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <NotesWorkspace />
      {children}
    </>
  );
}
