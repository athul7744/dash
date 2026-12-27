"use client";

import { AppHeader } from "@/components/AppHeader";
import { TagIndexSkeleton, TagListSkeleton, TagPageSkeleton } from "@/components/tags/TagSkeletons";
import { TagsFrame } from "@/components/tags/TagsFrame";
import { tagsApp } from "@/lib/shared/destinations";

/** Cold-start skeleton for `/tags` (`index`) and `/tags/<id>` (`tag`), in the surface's own frame. */
export function TagsLoadingSkeleton({ mode }: { mode: "index" | "tag" }) {
  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden bg-background">
      <AppHeader
        app={tagsApp}
        phoneTitle={mode === "tag" ? "none" : "bar"}
        back="/"
        mainAction={mode === "index" ? { label: "New tag", onClick: () => {}, disabled: true } : undefined}
      />
      <TagsFrame aside={<TagListSkeleton />}>{mode === "tag" ? <TagPageSkeleton /> : <TagIndexSkeleton />}</TagsFrame>
    </div>
  );
}
