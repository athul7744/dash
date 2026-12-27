import { Suspense } from "react";
import type { Metadata } from "next";

import { TagsSurface } from "@/components/tags/TagsSurface";

export const metadata: Metadata = {
  title: "Tags | Dash.",
  icons: { icon: "/icon-tags.svg" },
};

/**
 * The surface lives here, not in the pages, so the list of tags keeps its place
 * while the tag beside it changes. It reads the tag off the address.
 */
export default function TagsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense>
        <TagsSurface />
      </Suspense>
      {children}
    </>
  );
}
