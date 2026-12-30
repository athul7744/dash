"use client";

import { useCachedQuery } from '@/hooks/use-cached-query';
import { useSettled } from '@/hooks/use-settled';
import { AnimatePresence } from 'motion/react';
import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useState, useRef, useCallback } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Task } from '@/lib/powersync/AppSchema';
import { TaskCard } from '@/components/tasks/TaskCard';
import { v4 as uuidv4 } from 'uuid';
import { cn } from '@/lib/shared/utils';
import { AppHeader } from "@/components/AppHeader";
import { CollectionHeading } from "@/components/CollectionHeading";
import { EmptyState } from "@/components/shell/EmptyState";
import { useToast } from "@/components/toast/ToastProvider";
import { LoadMoreSentinel } from "@/components/shell/LoadMoreSentinel";
import { ManageTagsLink } from "@/components/tasks/ManageTagsLink";
import { TasksContentSkeleton, TasksFilterRowSkeleton } from "@/components/tasks/TasksPageSkeleton";
import { getApp } from "@/lib/shared/apps";
import { useNewItemParam } from "@/hooks/use-new-item-param";
import { useEntityTags } from "@/hooks/use-entity-tags";
import { buildTaskOrderBy, isTaskSort, type TaskSort } from "@/lib/tasks/tasks";
import { buildTaskGroupQuery, GROUP_PAGE_SIZE, groupTasks, type TaskGroupId, type TaskGroupRow } from "@/lib/tasks/task-groups";
import { TaskFilterBar } from "@/components/tasks/TaskFilterBar";
import { useAllTags } from '@/hooks/use-tags';

const tasksApp = getApp("tasks");

/** Cards in the first screens are rendered eagerly — see the content-visibility note below. */
const EAGER_CARD_COUNT = 6;
/** How many top-level tasks the flat list loads at a time. */
const PAGE_SIZE = 20;

export default function Home() {

  const [filterStates, setFilterStates] = useState<string[]>(['pending']);
  const [filterPriorities, setFilterPriorities] = useState<string[]>([]);
  const [filterTags, setFilterTags] = useState<string[]>([]);

  // Infinite scroll: how many top-level tasks are loaded, for the flat list and
  // for each section. They grow as a sentinel nears the viewport and
  // reset when the filters change.
  const [loadedCount, setLoadedCount] = useState(PAGE_SIZE);
  const [groupLimits, setGroupLimits] = useState<Partial<Record<TaskGroupId, number>>>({});

  const [newTask, setNewTask] = useState<Task | null>(null);

  // Order lives in the URL so it survives a reload, the back button, and opening
  // a task and returning. `?sort=` and `?reverse=1` are the whole state — an
  // unknown value falls back to the default rather than reaching SQL.
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const sortParam = searchParams.get('sort');
  const sort: TaskSort = isTaskSort(sortParam) ? sortParam : 'due';
  const reversed = searchParams.get('reverse') === '1';
  const setSort = useCallback((next: TaskSort, nextReversed: boolean) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === 'due') params.delete('sort');
    else params.set('sort', next);
    if (nextReversed) params.set('reverse', '1');
    else params.delete('reverse');
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [pathname, router, searchParams]);

  // The skeleton waits on the tags as well as the tasks, so this has to be
  // cached too or the flash comes back.
  const { tags: allTags, isLoading: loadingTags } = useAllTags();

  // Dynamic filter builder — applied to TOP-LEVEL tasks only (subtasks are loaded
  // per visible parent below). The stable `id` tiebreaker keeps the ordering
  // deterministic so growing the LIMIT never reshuffles, skips, or dupes a row.
  const parentConditions: string[] = ['parent_id IS NULL'];
  const filterArgs: (string | number)[] = [];

  if (filterStates.length > 0) {
    parentConditions.push(`state IN (${filterStates.map(() => '?').join(',')})`);
    filterArgs.push(...filterStates);
  } else {
    parentConditions.push(`state != 'trashed'`);
  }
  if (filterPriorities.length > 0) {
    parentConditions.push(`priority IN (${filterPriorities.map(() => '?').join(',')})`);
    filterArgs.push(...filterPriorities);
  }
  // Tag filter via the indexed entity_tags join (AND semantics: a task must
  // carry every selected tag — one membership subquery per tag).
  filterTags.forEach(tagId => {
    parentConditions.push(`id IN (SELECT entity_id FROM entity_tags WHERE entity_kind = 'task' AND tag_id = ?)`);
    filterArgs.push(tagId);
  });

  const whereClause = parentConditions.join(' AND ');
  const orderBy = `ORDER BY ${buildTaskOrderBy(sort, reversed)}`;

  // Due-date sections only make sense for tasks still to do: a finished or
  // trashed one is neither overdue nor upcoming. Titles have no sections.
  const onlyPending = filterStates.length === 1 && filterStates[0] === 'pending';
  const groupSort = sort === 'title' || (sort === 'due' && !onlyPending) ? null : sort;

  // The DB does the paging — only these rows land in JS.
  const listQuery = groupSort
    ? buildTaskGroupQuery({ sort: groupSort, reversed, where: whereClause, whereArgs: filterArgs, limits: groupLimits, now: new Date() })
    : { sql: `SELECT * FROM tasks WHERE ${whereClause} ${orderBy} LIMIT ?`, params: [...filterArgs, loadedCount] };
  const { data: topLevelTasks, isLoading: loadingTasks } = useCachedQuery<Task>(listQuery.sql, listQuery.params);

  // Total matching top-level tasks — drives "load more?" without counting in JS.
  const { data: countRows = [] } = useCachedQuery<{ c: number }>(
    `SELECT COUNT(*) AS c FROM tasks WHERE ${whereClause}`,
    filterArgs,
  );
  const totalTopLevel = countRows[0]?.c ?? 0;

  // Subtasks for the loaded parents only (scoped, not the whole table).
  const parentIds = topLevelTasks.map((t) => t.id);
  const { data: subtaskRows, isFetching: fetchingSubtasks } = useCachedQuery<Task>(
    parentIds.length
      ? `SELECT * FROM tasks WHERE parent_id IN (${parentIds.map(() => '?').join(',')})`
      : `SELECT * FROM tasks WHERE 0`,
    parentIds,
    { reportFetching: true },
  );
  // A card with subtasks is far taller, so the first list waits for them.
  const hasSubtasks = useSettled(loadingTasks || fetchingSubtasks);

  // Reset the scroll windows whenever the filters change (adjust-during-render, so
  // no setState-in-effect).
  const filterKey = `${filterStates.join()}|${filterPriorities.join()}|${filterTags.join()}|${sort}|${reversed}`;
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey);
  if (prevFilterKey !== filterKey) {
    setPrevFilterKey(filterKey);
    setLoadedCount(PAGE_SIZE);
    setGroupLimits({});
  }

  // The draft gives way as soon as its real row is in the list.
  const draft = newTask && !topLevelTasks.some((t) => t.id === newTask.id) ? newTask : null;

  const mainRef = useRef<HTMLElement | null>(null);
  const { toast } = useToast();

  const handleAddNewTask = () => {
    // One draft at a time: asking again goes back to it.
    if (draft) {
      mainRef.current?.scrollTo({ top: 0 });
      mainRef.current?.querySelector<HTMLElement>(`[data-draft] [aria-label="Task title"]`)?.focus();
      return;
    }
    setNewTask({
      id: uuidv4(),
      title: "",
      priority: "medium",
      link: "",
      state: "pending",
      due_date: "",
    } as Task);
    // It renders at the top, which may be far above where the list is scrolled to.
    mainRef.current?.scrollTo({ top: 0 });
    // If we add a task while viewing 'completed' or 'trashed' and NOT 'pending', ensure 'pending' is selected
    // (no state picked means all of them, so that needs nothing)
    if (filterStates.length > 0 && !filterStates.includes('pending')) {
      setFilterStates(prev => [...prev, 'pending']);
    }
  };

  // The saved row can sort below what is loaded, so the list alone may not show
  // that the save worked.
  const handleDraftSaved = () => {
    setNewTask(null);
    toast({ message: "Task added" });
  };

  const resetFilters = () => {
    // Not `['pending']`: clearing from a view that had no matches would land on
    // another one whenever the account holds no pending tasks. Everything but
    // the trash is the only state guaranteed to show something.
    setFilterStates([]);
    setFilterPriorities([]);
    setFilterTags([]);
  };

  // Command-palette "New task" (/tasks?new=1) opens a fresh draft on arrival.
  useNewItemParam(handleAddNewTask, true);

  // Whether the account holds any task at all, trashed ones included. The empty
  // state says something different when the list is empty because nothing
  // exists than when filters (or the trash) are hiding what does.
  const { data: anyTaskCount = [] } = useCachedQuery<{ c: number }>(
    `SELECT COUNT(*) AS c FROM tasks`,
  );
  const hasAnyTask = (anyTaskCount[0]?.c ?? 0) > 0;

  // Subtasks grouped by parent (scoped query, so only loaded parents' children).
  const getSubtasks = (parentId: string) => subtaskRows.filter(t => t.parent_id === parentId);

  // Tags for the visible parent cards, batched into one query (entity_tags).
  const taskTags = useEntityTags(topLevelTasks.map((t) => t.id));

  const loadMore = () => setLoadedCount((n) => n + PAGE_SIZE);
  const limitOf = (id: TaskGroupId) => groupLimits[id] ?? GROUP_PAGE_SIZE;
  const loadMoreOf = (id: TaskGroupId) => setGroupLimits((limits) => ({ ...limits, [id]: limitOf(id) + GROUP_PAGE_SIZE }));

  // For one frame after switching views the rows are still the other view's.
  const groups = groupSort ? groupTasks(topLevelTasks as TaskGroupRow[], groupSort, reversed) : [];
  const allLoaded = groupSort
    ? groups.every((group) => group.total <= limitOf(group.id))
    : totalTopLevel <= loadedCount;

  // content-visibility skips layout/paint for off-screen cards, so DOM cost stays
  // flat however many are loaded; the remembered intrinsic size keeps the
  // scrollbar stable. Not on the first cards though: on content that is already on
  // screen it only makes the browser work out visibility boundaries before the
  // first paint.
  const renderCard = (task: Task, index: number, isDraft = false) => (
    <div
      key={task.id}
      data-draft={isDraft || undefined}
      className={cn(
        "break-inside-avoid",
        index >= EAGER_CARD_COUNT && "[content-visibility:auto] [contain-intrinsic-size:auto_150px]"
      )}
    >
      <TaskCard
        task={task}
        subtasks={isDraft ? [] : getSubtasks(task.id)}
        tagIds={taskTags.get(task.id) ?? []}
        isNew={isDraft}
        onNewCancel={() => setNewTask(null)}
        onNewSaved={handleDraftSaved}
      />
    </div>
  );

  const isInitialLoading = loadingTags || !hasSubtasks || (loadingTasks && topLevelTasks.length === 0);

  return (
    <div className="flex flex-col h-full w-full bg-background overflow-hidden min-w-0">
      
      {/* Shared Header with App Switcher */}
      <AppHeader
        app={tasksApp}
        mainAction={{ label: "New task", onClick: handleAddNewTask }}
        actions={<ManageTagsLink />}
      >
        {isInitialLoading ? (
          <TasksFilterRowSkeleton />
        ) : (
          <TaskFilterBar
            filterStates={filterStates}
            onFilterStatesChange={setFilterStates}
            filterPriorities={filterPriorities}
            onFilterPrioritiesChange={setFilterPriorities}
            filterTags={filterTags}
            onFilterTagsChange={setFilterTags}
            allTags={allTags}
            sort={sort}
            sortReversed={reversed}
            onSortChange={setSort}
          />
        )}
      </AppHeader>

      {isInitialLoading ? <TasksContentSkeleton /> : <main
        ref={mainRef}
        className="skeleton-settle-in flex-1 overflow-x-hidden overflow-y-auto px-[var(--app-gutter-x)] pt-[22px] pb-[var(--mobile-bottom-fab-clearance)] sm:pt-7 sm:pb-15">
        <div className="mx-auto max-w-7xl">
          {topLevelTasks.length === 0 && !draft ? (
            hasAnyTask ? (
              <EmptyState
                action={
                  <Button onClick={resetFilters} variant="outline">
                    <X aria-hidden />
                    Clear filters
                  </Button>
                }
              >
                No tasks match your filters.
              </EmptyState>
            ) : (
              <EmptyState
                action={
                  <Button onClick={handleAddNewTask}>
                    <Plus aria-hidden />
                    New task
                  </Button>
                }
              >
                No tasks yet. Add your first one to get started.
              </EmptyState>
            )
          ) : (
            <>
              {groupSort ? (
                <>
                  <AnimatePresence>
                    {draft ? <div key={draft.id} className="mb-5 sm:max-w-[400px]">{renderCard(draft, 0, true)}</div> : null}
                  </AnimatePresence>
                  {/* Sections stack on a phone and stand side by side from `sm`,
                      wrapping to a second row when the window can't hold them all. */}
                  <div className="flex flex-col gap-5 sm:flex-row sm:flex-wrap sm:items-start sm:gap-x-[22px] sm:gap-y-8">
                    {groups.map((group) => (
                      <section key={group.id} aria-label={group.label} className="min-w-0 sm:max-w-[400px] sm:min-w-[270px] sm:flex-1 sm:basis-0">
                        <CollectionHeading label={group.label} count={group.total} late={group.id === "overdue"} className="mb-3" />
                        <div className="flex flex-col gap-3">
                          <AnimatePresence>
                            {group.tasks.map((task, index) => renderCard(task, index))}
                          </AnimatePresence>
                        </div>
                        {group.total > limitOf(group.id) ? (
                          <LoadMoreSentinel loaded={group.tasks.length} busy={loadingTasks} onLoadMore={() => loadMoreOf(group.id)} />
                        ) : null}
                      </section>
                    ))}
                  </div>
                </>
              ) : (
                <div className="columns-1 gap-[22px] space-y-3 md:columns-2 xl:columns-3">
                  <AnimatePresence>
                    {draft ? renderCard(draft, 0, true) : null}
                    {topLevelTasks.map((task, index) => renderCard(task, index))}
                  </AnimatePresence>
                </div>
              )}

              {!groupSort && !allLoaded ? <LoadMoreSentinel loaded={topLevelTasks.length} busy={loadingTasks} onLoadMore={loadMore} /> : null}
              {allLoaded && totalTopLevel > PAGE_SIZE ? (
                <p className="py-8 text-center text-sm text-muted-foreground">All {totalTopLevel} tasks loaded</p>
              ) : null}
            </>
          )}
        </div>
      </main>}

    </div>
  );
}
