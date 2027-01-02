"use client";

import { usePathname } from "next/navigation";

import { BookmarkBones } from "@/components/skeletons/BookmarkBones";
import { BookmarksLoadingSkeleton } from "@/components/skeletons/BookmarksLoadingSkeleton";
import { BrandLoader } from "@/components/skeletons/BrandLoader";
import { DashboardLoadingSkeleton } from "@/components/skeletons/DashboardLoadingSkeleton";
import { DayLoadingSkeleton } from "@/components/skeletons/DayLoadingSkeleton";
import { NotesLoadingSkeleton } from "@/components/skeletons/NotesLoadingSkeleton";
import { QuotesLoadingSkeleton } from "@/components/skeletons/QuotesLoadingSkeleton";
import { EventsLoadingSkeleton } from "@/components/skeletons/EventsLoadingSkeleton";
import { EventDetailLoadingSkeleton } from "@/components/skeletons/EventDetailLoadingSkeleton";
import { TagsLoadingSkeleton } from "@/components/skeletons/TagsLoadingSkeleton";
import { TasksLoadingSkeleton } from "@/components/skeletons/TasksLoadingSkeleton";
import { TrackerLoadingSkeleton } from "@/components/skeletons/TrackerLoadingSkeleton";
import { TrashLoadingSkeleton } from "@/components/skeletons/TrashLoadingSkeleton";
import { YearLoadingSkeleton } from "@/components/skeletons/YearLoadingSkeleton";

type TrackerView = "week" | "activity" | "mood";

/**
 * Cold-start fallback shown while the local PowerSync DB opens (see
 * PowerSyncProvider). Picks the route-shaped skeleton by pathname — including
 * the tracker/notes view segment — so the boot screen matches the destination
 * with no blank "Loading…" gap and no wrong-then-right skeleton swap. The root
 * `loading.tsx` renders it too, since that covers every route without its own.
 */
export function AppBootSkeleton() {
  const path = usePathname();

  if (path.startsWith("/tracker")) {
    // /tracker/<view>; bare /tracker (server-redirected to week) also lands here.
    const seg = path.split("/")[2];
    const view: TrackerView = seg === "activity" || seg === "mood" ? seg : "week";
    return <TrackerLoadingSkeleton view={view} />;
  }
  if (path.startsWith("/day")) return <DayLoadingSkeleton />;
  if (path.startsWith("/tasks")) return <TasksLoadingSkeleton />;
  if (path.startsWith("/quotes")) return <QuotesLoadingSkeleton />;
  if (path.startsWith("/read") || path === "/bookmarks/sort") return <BookmarkBones />;
  if (path.startsWith("/bookmarks")) return <BookmarksLoadingSkeleton />;
  // `/events/<id>` boots the single-subject detail skeleton, bare `/events` the grid.
  if (path.startsWith("/events")) {
    return /^\/events\/.+/.test(path) ? <EventDetailLoadingSkeleton /> : <EventsLoadingSkeleton />;
  }
  if (path.startsWith("/tags")) return <TagsLoadingSkeleton mode={/^\/tags\/.+/.test(path) ? "tag" : "index"} />;
  if (path.startsWith("/graph")) return <NotesLoadingSkeleton mode="graph" />;
  if (path.startsWith("/notes")) {
    // `/notes/<id>` boots the editor, bare `/notes` the overview.
    return <NotesLoadingSkeleton mode={/^\/notes\/.+/.test(path) ? "editor" : "overview"} />;
  }
  if (path.startsWith("/year")) return <YearLoadingSkeleton />;
  if (path.startsWith("/trash")) return <TrashLoadingSkeleton />;
  if (path === "/") {
    // The tour may be next, which looks nothing like the dashboard. This is in the page
    // before any code runs, so both are here and the layout's script says which shows.
    return (
      <>
        <div className="in-data-maybe-new:hidden"><DashboardLoadingSkeleton /></div>
        <div className="hidden in-data-maybe-new:block"><BrandLoader /></div>
      </>
    );
  }
  return <BrandLoader />;
}
