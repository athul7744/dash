"use client";

import { useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";

/**
 * The end of a list that has more to load. It asks for the next page while it is
 * within a screen or so of the viewport.
 *
 * It watches from the `<main>` it is in, which is what scrolls: a margin on the
 * viewport is cut off by a scroller inside it, so the list would only load once this
 * was already in sight. `loaded`
 * and `busy` restart the watch once a page is in, since an observer only reports
 * a change and a short page can leave this exactly as visible as it was.
 */
export function LoadMoreSentinel({ loaded, busy, onLoadMore }: {
  loaded: number;
  /** A page is on its way; don't ask for another. */
  busy: boolean;
  onLoadMore: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const latest = useRef(onLoadMore);
  useEffect(() => { latest.current = onLoadMore; });

  useEffect(() => {
    const el = ref.current;
    if (!el || busy) return;
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) latest.current(); },
      { root: el.closest("main"), rootMargin: "600px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loaded, busy]);

  return (
    <div ref={ref} className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" aria-hidden />
      Loading more…
    </div>
  );
}
