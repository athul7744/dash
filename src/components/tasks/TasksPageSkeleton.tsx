import { Skeleton, SkeletonWave } from "@/components/ui/skeleton";

/**
 * Mirrors `TaskFilterBar`: state and priority pills on the left, the tag filter
 * and sort tools on the right. Same heights as the real row, so nothing shifts
 * when it lands.
 */
export function TasksFilterRowSkeleton() {
  return (
    <div className="-my-1.5 flex items-stretch sm:gap-4">
      <div className="flex min-w-0 flex-1 items-center gap-[7px] overflow-hidden py-1.5 sm:gap-2">
        {["w-[88px]", "w-[111px]", "w-[92px]", "w-[62px]", "w-[88px]", "w-[66px]", "w-[83px]"].map((width, i) => (
          <Skeleton key={i} className={`h-[38px] shrink-0 rounded-full ${width}`} />
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-[7px] py-1.5 max-sm:border-l max-sm:border-border max-sm:pl-[7px] sm:gap-2">
        <Skeleton className="h-10 w-10 rounded-xl sm:h-9 sm:w-20" />
        <Skeleton className="h-10 w-[70px] rounded-xl sm:h-9 sm:w-28" />
      </div>
    </div>
  );
}

function TaskCardSkeleton() {
  return (
    <div className="flex rounded-[18px] border border-border bg-card py-2.5 pr-3.5 pl-1.5">
      <div className="grid size-11 shrink-0 place-items-center">
        <Skeleton className="size-[26px] rounded-full" />
      </div>
      <div className="min-w-0 flex-1 pt-3 pl-1">
        <div className="flex items-center gap-2.5">
          <Skeleton className="h-[18px] w-2/3" />
          <Skeleton className="mr-[5px] ml-auto size-3.5 rounded-full" />
        </div>
        <div className="mt-2.5 flex h-7 items-center gap-2 max-sm:h-7">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-[22px] w-16 rounded-[7px]" />
          <Skeleton className="h-[22px] w-14 rounded-[7px]" />
        </div>
        <div className="mt-1.5 flex h-[31px] items-center justify-end gap-4 max-sm:gap-6">
          {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="size-4 rounded" />)}
        </div>
      </div>
    </div>
  );
}

/** The due-date view, which is what the page opens on: stacked sections on a phone, columns on a desktop. */
export function TasksContentSkeleton() {
  return (
    <main className="flex-1 overflow-x-hidden overflow-y-auto px-[var(--app-gutter-x)] pt-[22px] pb-[var(--mobile-bottom-fab-clearance)] sm:pt-7 sm:pb-15">
      <SkeletonWave className="mx-auto flex max-w-7xl flex-col gap-5 sm:flex-row sm:flex-wrap sm:items-start sm:gap-x-[22px] sm:gap-y-8">
        {[1, 2, 4].map((cards) => (
          <div key={cards} className="min-w-0 sm:max-w-[400px] sm:min-w-[270px] sm:flex-1 sm:basis-0">
            <div className="mb-3 flex h-[21px] items-center">
              <Skeleton className="h-4 w-24" />
            </div>
            <div className="flex flex-col gap-3">
              {Array.from({ length: cards }, (_, i) => <TaskCardSkeleton key={i} />)}
            </div>
          </div>
        ))}
      </SkeletonWave>
    </main>
  );
}
