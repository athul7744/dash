"use client";

import { AppHeader } from "@/components/AppHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { getApp } from "@/lib/shared/apps";

export const TextBones = () => (
  <div className="skeleton-late space-y-3" aria-hidden>
    {["w-full", "w-11/12", "w-full", "w-3/4", "w-full", "w-10/12", "w-full", "w-2/3"].map((width, index) => (
      <Skeleton key={index} className={`h-5 ${width}`} />
    ))}
  </div>
);

export const ArticleBones = () => (
  <div role="status" aria-label="Loading">
    <Skeleton className="h-10 w-11/12" />
    <Skeleton className="mt-2 h-10 w-2/3" />
    <Skeleton className="mt-4 mb-10 h-5 w-40" />
    <TextBones />
  </div>
);

/** A cold start on one bookmark: reading it, or sorting. */
export const BookmarkBones = () => (
  <>
    <AppHeader app={getApp("bookmarks")} back="/bookmarks" />
    <div className="mx-auto max-w-2xl px-[var(--app-gutter-x)] pt-5 sm:pt-8">
      <ArticleBones />
    </div>
  </>
);
