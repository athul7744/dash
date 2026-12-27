import type { ReactNode } from "react";

/** Under the header on both tag routes: the list of tags beside the page on a desktop, and the page's one scroller. */
export function TagsFrame({ aside, children }: { aside: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1">
      <aside aria-label="Tags" className="hidden w-[272px] shrink-0 overflow-y-auto border-r border-border px-3 py-4 md:block">{aside}</aside>
      <div className="min-w-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
    </div>
  );
}
