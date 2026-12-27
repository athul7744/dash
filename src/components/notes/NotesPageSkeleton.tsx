import { Skeleton, SkeletonWave } from "@/components/ui/skeleton";
import { useNotesOverviewView } from "@/hooks/use-notes-overview-view";
import type { OverviewView } from "@/lib/notes/overview-view";

// Every placeholder here is the size of what it stands for, so nothing moves when
// the content arrives.

/* ============================ The list ============================ */

function NotesOverviewGallerySkeleton() {
  return (
    <SkeletonWave className="grid grid-cols-2 gap-3 sm:gap-[18px] sm:[grid-template-columns:repeat(auto-fill,minmax(15.5rem,1fr))]">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="flex min-h-36 flex-col rounded-[18px] border border-border bg-card px-3.5 py-3 sm:px-4 sm:pb-3.5">
          <Skeleton className="size-6 rounded-md" />
          <Skeleton className="mt-3 h-5 w-3/4" />
          <Skeleton className="mt-2.5 h-3.5 w-full" />
          <Skeleton className="mt-1.5 h-3.5 w-full" />
          <Skeleton className="mt-1.5 h-3.5 w-1/2" />
          <div className="mt-auto flex items-center gap-2 pt-3">
            <Skeleton className="size-2 rounded-full" />
            <Skeleton className="h-3 w-16" />
            <Skeleton className="ml-auto h-3 w-8" />
          </div>
        </div>
      ))}
    </SkeletonWave>
  );
}

function NotesOverviewRowsSkeleton() {
  return (
    <SkeletonWave className="rounded-[18px] border border-border bg-card p-1">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="flex h-16 items-center gap-3 border-t border-border px-2.5 first:border-t-0">
          <Skeleton className="size-9 shrink-0 rounded-[10px]" />
          <Skeleton className="h-4 w-40" />
          <Skeleton className="hidden h-3.5 w-1/3 sm:block" />
          <Skeleton className="mr-12 ml-auto h-3 w-10" />
        </div>
      ))}
    </SkeletonWave>
  );
}

function NotesOverviewSpineSkeleton({ pins = false }: { pins?: boolean }) {
  if (pins) {
    return (
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-11 w-40 rounded-full" />
        <Skeleton className="h-11 w-48 rounded-full" />
      </div>
    );
  }

  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-3 bottom-3 left-[7px] w-px bg-border" aria-hidden="true" />
      <SkeletonWave className="space-y-4">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="relative pl-7">
            <span className="absolute top-1.5 left-[2px] size-2.5 rounded-full bg-muted ring-4 ring-background" />
            <Skeleton className="h-3.5 w-12" />
            <Skeleton className="mt-3 h-5 w-48" />
            <Skeleton className="mt-3 h-3.5 w-2/3" />
          </div>
        ))}
      </SkeletonWave>
    </div>
  );
}

/** One group in the layout the list is set to. */
export function OverviewSkeleton({ view, section }: { view: OverviewView; section: "favorites" | "recent" }) {
  if (view === "rows") return <NotesOverviewRowsSkeleton />;
  if (view === "spine") return <NotesOverviewSpineSkeleton pins={section === "favorites"} />;
  return <NotesOverviewGallerySkeleton />;
}

/** The list's search field and tags. */
export function NotesListBarSkeleton() {
  return (
    <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-2 gap-y-2.5 sm:flex-nowrap sm:gap-x-4">
      <Skeleton className="h-12 min-w-0 flex-1 rounded-full sm:h-10 sm:flex-none sm:basis-60" />
      <Skeleton className="size-12 shrink-0 rounded-full sm:hidden" />
      <div className="flex h-11 min-w-0 items-center gap-[7px] overflow-hidden max-sm:w-full sm:flex-1">
        {["w-24", "w-28", "w-20", "w-24"].map((width, index) => (
          <Skeleton key={index} className={`h-[38px] shrink-0 rounded-full sm:h-[34px] ${width}`} />
        ))}
      </div>
    </div>
  );
}

export function NotesOverviewSkeleton() {
  const { view } = useNotesOverviewView();
  return (
    <div className="space-y-7">
      {["w-20", "w-32"].map((width, index) => (
        <section key={width}>
          <div className="flex h-11 items-center gap-2 sm:h-9">
            <Skeleton className="size-[17px] rounded-full" />
            <Skeleton className={`h-4 ${width}`} />
            {index === 0 ? <Skeleton className="ml-auto h-10 w-[142px] rounded-full sm:h-9 sm:w-72" /> : null}
          </div>
          <div className="pt-2">
            <OverviewSkeleton view={view} section={index === 0 ? "favorites" : "recent"} />
          </div>
        </section>
      ))}
    </div>
  );
}

/* ============================ An open note ============================ */

/** The pages panel's groups. */
export function NotesPagesPanelSkeleton() {
  return (
    <div>
      {[["w-3/4", "w-5/6"], ["w-full", "w-2/3", "w-4/5"], ["w-1/2", "w-2/5"]].map((rows, group) => (
        <div key={group}>
          <div className="flex h-11 items-center gap-2 px-2.5">
            <Skeleton className="size-4 rounded-full" />
            <Skeleton className="h-4 w-24" />
          </div>
          {rows.map((width, index) => (
            <div key={index} className="flex h-11 items-center gap-2.5 px-2.5 sm:h-9">
              <Skeleton className="size-[22px] shrink-0 rounded-md" />
              <Skeleton className={`h-3.5 ${width}`} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** The note's lines. Also the editor's own loading state, under a heading that is already there. */
export function NotesEditorBodySkeleton() {
  return (
    <div className="space-y-4 pt-1">
      {["w-4/5", "w-full", "w-11/12", "w-2/3", "w-full", "w-3/4"].map((width, index) => (
        <Skeleton key={index} className={`h-4 ${width}`} />
      ))}
    </div>
  );
}

export function NotesEditorMainSkeleton() {
  return (
    <div className="px-5 pt-3 sm:px-0 sm:pt-5">
      <Skeleton className="h-10 w-3/4 sm:h-13" />
      <Skeleton className="mt-4 h-4 w-3/5" />
      <div className="mt-4 flex gap-2">
        <Skeleton className="h-7 w-20 rounded-[7px]" />
        <Skeleton className="h-7 w-24 rounded-[7px]" />
      </div>
      <Skeleton className="mt-6 mb-5 h-4 w-24" />
      <NotesEditorBodySkeleton />
    </div>
  );
}

/** The bar over a note and the pages panel beside it. */
export function NoteScreenSkeleton() {
  return (
    <>
      <div className="shrink-0 border-b border-border px-4 pt-[env(safe-area-inset-top,0px)] sm:hidden">
        <div className="flex h-[46px] items-center gap-4">
          <Skeleton className="size-5 rounded" />
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="ml-auto size-5 rounded" />
          <Skeleton className="size-5 rounded" />
          <Skeleton className="size-5 rounded" />
        </div>
        <div className="-mt-1 flex h-10 items-center px-0.5">
          <Skeleton className="h-3.5 w-40" />
        </div>
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="hidden w-[272px] shrink-0 border-r border-border p-3 sm:block">
          <Skeleton className="mb-2 h-10 rounded-full" />
          <NotesPagesPanelSkeleton />
        </div>
        <div className="min-w-0 flex-1">
          <div className="hidden h-[52px] items-center gap-4 border-b border-border px-5 sm:flex">
            <Skeleton className="size-[18px] rounded" />
            <Skeleton className="h-3.5 w-40" />
            <Skeleton className="ml-auto h-3.5 w-24" />
          </div>
          <div className="pt-3.5 sm:px-10 sm:pt-6">
            <div className="mx-auto max-w-[720px]">
              <NotesEditorMainSkeleton />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/* ============================ The graph ============================ */

export function NotesGraphControlsSkeleton() {
  return (
    <div className="flex items-center gap-2 sm:gap-4">
      <Skeleton className="h-12 min-w-0 flex-1 rounded-full sm:ml-20 sm:h-10 sm:max-w-72" />
      <Skeleton className="size-12 shrink-0 rounded-full sm:hidden" />
      <Skeleton className="ml-auto hidden h-6 w-72 rounded-full sm:block" />
    </div>
  );
}

/** Ghost nodes where the graph will draw. */
export function NotesGraphSkeleton() {
  return (
    <main className="relative min-h-0 flex-1 overflow-hidden">
      <Skeleton className="absolute top-[18%] left-1/2 size-24 -translate-x-1/2 rounded-full" />
      <Skeleton className="absolute top-[40%] left-[18%] size-16 rounded-full" />
      <Skeleton className="absolute top-[38%] right-[18%] size-20 rounded-full" />
      <Skeleton className="absolute top-[58%] left-[34%] size-16 rounded-full" />
      <Skeleton className="absolute top-[60%] right-[32%] size-12 rounded-full" />
    </main>
  );
}
