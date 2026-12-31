import type { Metadata } from "next";

import { TagsSurface } from "@/components/tags/TagsSurface";

export const metadata: Metadata = {
  title: "Tags | Dash.",
  icons: { icon: "/icon-tags.svg" },
};

/**
 * The surface lives here, not in the pages, so the list of tags keeps its place
 * while the tag beside it changes. It reads the tag off the address.
 *
 * No `<Suspense>` here: on a first visit it would show its empty fallback, a blank screen.
 * Without one, the last screen or the app's own loading screen shows until this one is ready.
 */
export default function TagsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <TagsSurface />
      {children}
    </>
  );
}
