import type { Metadata } from "next";

import { TrackerWorkspace } from "@/components/tracker/TrackerWorkspace";

export const metadata: Metadata = {
  title: "Tracker | Dash.",
  icons: { icon: "/icon-tracker.svg" },
};

/**
 * The tracker shell lives here, not in the page, so it persists across the
 * `/tracker/<view>` segment changes — the route loading boundary only wraps
 * `children` (an empty page), so switching views never flashes a skeleton.
 *
 * No `<Suspense>` here: on a first visit it would show its empty fallback, a blank screen.
 * Without one, the last screen or the app's own loading screen shows until this one is ready.
 */
export default function TrackerLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <TrackerWorkspace />
      {children}
    </>
  );
}
