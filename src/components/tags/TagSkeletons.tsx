import { Skeleton, SkeletonWave } from "@/components/ui/skeleton";

/** The desktop's list of tags. */
export function TagListSkeleton() {
  return (
    <>
      <div className="flex h-10 items-center pb-1.5 pl-2.5">
        <Skeleton className="h-4 w-12" />
      </div>
      <SkeletonWave>
        {Array.from({ length: 9 }).map((_, i) => (
          <div key={i} className="flex h-11 items-center gap-3 px-3">
            <Skeleton className="size-3 shrink-0 rounded-full" />
            <Skeleton className="h-3.5 flex-1" />
            <Skeleton className="h-3 w-5" />
          </div>
        ))}
      </SkeletonWave>
    </>
  );
}

/** The index: the legend, then a pill, a count and a bar per tag. */
export function TagIndexSkeleton() {
  return (
    <div className="px-4 pt-4 pb-[var(--mobile-bottom-fab-clearance)] sm:px-9 sm:pt-7">
      <div className="max-w-3xl">
        <Skeleton className="h-[19px] w-72 max-w-full" />
        {/* The legend wraps on a phone. */}
        <Skeleton className="mt-1.5 h-[19px] w-14 sm:hidden" />
        <SkeletonWave className="mt-4 divide-y divide-border rounded-[18px] border border-border bg-card pr-1 pl-4">
          {[88, 64, 76, 52, 70, 58, 80].map((width, i) => (
            <div key={i} className="flex min-h-[68px] items-center">
              <div className="flex-1">
                <div className="flex items-center gap-2.5">
                  <Skeleton className="h-6 rounded-[7px]" style={{ width }} />
                  <Skeleton className="h-3 w-14" />
                </div>
                <Skeleton className="mt-2.5 h-[5px] rounded-full" style={{ width: `${95 - i * 12}%` }} />
              </div>
              <div className="grid size-11 place-items-center">
                <Skeleton className="size-4" />
              </div>
            </div>
          ))}
        </SkeletonWave>
      </div>
    </div>
  );
}

/** One tag: its name, the kind pills, the tags to narrow to, and two groups of rows. */
export function TagPageSkeleton() {
  return (
    <div>
      <div className="border-b border-border px-4 pt-[env(safe-area-inset-top,0px)] sm:px-9 sm:pt-7 md:border-0">
        <div className="flex h-13 items-center sm:-mt-3 md:hidden">
          <Skeleton className="h-4 w-16" />
        </div>
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 sm:gap-y-2">
          <div className="mt-1.5 flex h-[42px] items-center gap-3 max-sm:w-full sm:mt-0 sm:h-[55px] sm:gap-3.5">
            <Skeleton className="size-[22px] rounded-[7px] sm:size-7 sm:rounded-[9px]" />
            <Skeleton className="h-8 w-36 sm:h-10 sm:w-48" />
          </div>
          <div className="flex h-10 items-center sm:self-end">
            <Skeleton className="h-4 w-20" />
          </div>
        </div>
        <div className="mt-1 flex gap-[7px] overflow-hidden pt-1.5 pb-3 sm:mt-4 sm:pb-0">
          {[64, 88, 82, 116, 90].map((width, i) => (
            <Skeleton key={i} className="h-[38px] shrink-0 rounded-full" style={{ width }} />
          ))}
        </div>
      </div>
      <div className="px-4 pt-4 pb-[var(--mobile-bottom-fab-clearance)] sm:px-9 sm:pt-3.5">
        <div className="flex h-[46px] items-center gap-2 overflow-hidden sm:h-[38px]">
          <Skeleton className="h-3 w-16 shrink-0" />
          {[84, 96, 78].map((width, i) => (
            <Skeleton key={i} className="h-[38px] shrink-0 rounded-full" style={{ width }} />
          ))}
        </div>
        <div className="gap-x-[22px] xl:columns-2">
          {[3, 4].map((rows, group) => (
            <div key={group} className="break-inside-avoid pt-6 sm:pt-[22px]">
              <Skeleton className="mb-2.5 h-4 w-24" />
              <SkeletonWave className="rounded-[18px] border border-border bg-card px-3.5">
                {Array.from({ length: rows }).map((_, row) => (
                  <div key={row} className="flex min-h-[60px] items-center gap-3 border-border not-first:border-t">
                    <Skeleton className="size-[34px] shrink-0 rounded-[10px]" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-3/5" />
                      <Skeleton className="h-3 w-2/5" />
                    </div>
                  </div>
                ))}
              </SkeletonWave>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
