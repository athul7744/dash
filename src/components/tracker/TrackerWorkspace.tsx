"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { addWeeks, format, startOfWeek, endOfWeek, eachDayOfInterval, getYear } from "date-fns";
import { Timer, CalendarDays, Activity, MoonStar, Smile, SmilePlus } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";

import { AppHeader } from "@/components/AppHeader";
import { ActivityToolbar } from "@/components/tracker/ActivityToolbar";
import { StarterOffer } from "@/components/tracker/StarterOffer";
import { TimeGrid } from "@/components/tracker/TimeGrid";
import { FillYearDialog } from "@/components/tracker/FillYearDialog";
import { ManageActivitiesDialog } from "@/components/tracker/ManageActivitiesDialog";
import { ManageMoodsDialog } from "@/components/tracker/ManageMoodsDialog";
import { WeekGridFrame } from "@/components/tracker/WeekGridFrame";
import { UndoButton } from "@/components/tracker/UndoButton";
import { WeekNavigator } from "@/components/tracker/WeekNavigator";
import { WeekWidgets } from "@/components/tracker/widgets";
import { WeekJournalDiary } from "@/components/journal/WeekJournalDiary";
import { WeekViewSkeleton } from "@/components/tracker/WeekViewSkeleton";
import { YearActivityGrid } from "@/components/tracker/YearActivityGrid";
import { YearSelect } from "@/components/tracker/YearSelect";
import { YearRatingGrid } from "@/components/tracker/YearRatingGrid";
import { PhoneFloat } from "@/components/shell/MainButton";
import { getCurrentUserId } from "@/lib/shared/auth";
import { getApp } from "@/lib/shared/apps";
import { flushAllUpdates } from "@/lib/shared/debounced-update";
import { flushAllBlockDocumentPersisters } from "@/lib/notes/editor/block-persister";
import { cn } from "@/lib/shared/utils";
import { SPRING_SOFT } from "@/lib/shared/motion";
import { useSwipe } from "@/hooks/use-swipe";
import { useGridHistory, useUndoKeys } from "@/hooks/use-grid-history";
import { useTimeGrid } from "@/hooks/use-time-grid";
import { localDateKey, localDayFromKey } from "@/lib/tracker/day-keys";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { HEADER_ACTION } from "@/components/ui/tool-button";

const trackerApp = getApp("tracker");
const TRACKER_TABS = [
  { id: "week" as const, label: "Week", icon: CalendarDays },
  { id: "activity" as const, label: "Activity", icon: Activity },
  { id: "mood" as const, label: "Mood", icon: Smile },
];

type ViewMode = "week" | "activity" | "mood";

/**
 * The whole tracker UI. Mounted by `tracker/layout.tsx` (not the page) so it
 * persists across `/tracker/<view>` segment changes — the view is read from the
 * pathname, so switching views is a re-render, never a remount or a route
 * loading-boundary flash. The `[view]` page and `loading.tsx` return null.
 */
export function TrackerWorkspace() {
  const reduce = useReducedMotion();
  const router = useRouter();
  const pathname = usePathname();
  const [activeActivity, setActiveActivity] = useState<string | null>(null);
  // View is the path segment (/tracker/<view>); anything unexpected falls to week.
  const viewSeg = pathname.split("/")[2];
  const routeView: ViewMode = viewSeg === "activity" || viewSeg === "mood" ? viewSeg : "week";
  const [pendingView, setPendingView] = useState<ViewMode | null>(null);
  const view = pendingView ?? routeView;
  const setView = (nextView: ViewMode) => {
    if (nextView === routeView && pendingView === null) return;
    setPendingView(nextView);
    router.push(`/tracker/${nextView}`, { scroll: false });
  };
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const stepWeek = (weeks: 1 | -1) => setCurrentDate((date) => addWeeks(date, weeks));
  const swipeWeek = useSwipe(stepWeek);
  const [selectedYear, setSelectedYear] = useState(() => getYear(new Date()));
  const [isManageActivitiesOpen, setIsManageActivitiesOpen] = useState(false);
  const [isManageMoodsOpen, setIsManageMoodsOpen] = useState(false);
  const [isFillYearOpen, setIsFillYearOpen] = useState(false);

  // Clear the pending view once navigation lands on it (render-time guard, not
  // an effect, to avoid a cascading-render pass).
  if (pendingView !== null && pendingView === routeView) {
    setPendingView(null);
  }

  // Each view is built the first time it is opened and kept mounted after.
  // Switching tabs then shows and hides panels instead of tearing one down and
  // building the next — a year heatmap that unmounts loses its queries, so
  // coming back to it started from nothing and drew a full skeleton over data
  // the app already had, on every switch.
  const [visited, setVisited] = useState<Set<ViewMode>>(() => new Set([view]));
  if (!visited.has(view)) setVisited(new Set(visited).add(view));

  // A view comes in from the side its tab is on. None on arrival.
  const tabOf = (id: ViewMode) => TRACKER_TABS.findIndex((tab) => tab.id === id);
  const [shown, setShown] = useState({ view, from: 0 });
  if (shown.view !== view) setShown({ view, from: tabOf(view) > tabOf(shown.view) ? 1 : -1 });
  const panel = shown.from ? "slide-in-side" : undefined;
  const panelStyle = { "--slide-from": shown.from } as CSSProperties;

  useEffect(() => {
    void getCurrentUserId();
  }, []);

  // Save what is still waiting when the tracker closes; leaving the app altogether
  // is `FlushOnHide`'s.
  useEffect(() => () => {
    void flushAllUpdates();
    void flushAllBlockDocumentPersisters();
  }, []);

  // Build the 7-day window based on selected week (Mon–Sun)
  const days = useMemo(() => {
    const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 });
    const weekEnd = endOfWeek(currentDate, { weekStartsOn: 1 });
    return eachDayOfInterval({ start: weekStart, end: weekEnd });
  }, [currentDate]);

  // Cells, ratings and their writes — shared with the Day surface.
  const grid = useTimeGrid(days);
  const { activityTypes, colorMap: activityColorMap, categoryMap: activityCategoryMap, moods } = grid;

  // A step may have been made on another week; going there shows what it changed.
  const history = useGridHistory(grid, (dateKey) => {
    if (!days.some((day) => localDateKey(day) === dateKey)) setCurrentDate(localDayFromKey(dateKey));
  });
  useUndoKeys(history, view === "week");

  // Keep widget props consistent: only update when gridData belongs to current days.
  // useQuery resolves a frame late on week change, so widgets would briefly see
  // new days + stale data, causing an empty-state flash. Held as derived state
  // (updated at render time when fresh) so the last consistent set survives the
  // stale frame — no ref access during render.
  const isDataStale = useMemo(() => {
    if (grid.data.size === 0) return false; // genuinely empty week — not stale
    const firstKey = grid.data.keys().next().value as string | undefined;
    if (!firstKey) return false;
    const keyDate = firstKey.split("|")[0];
    const startDate = format(days[0], "yyyy-MM-dd");
    const endDate = format(days[days.length - 1], "yyyy-MM-dd");
    return keyDate < startDate || keyDate > endDate;
  }, [days, grid.data]);

  const [widgetData, setWidgetData] = useState({ days, data: grid.data, ratings: grid.ratings });
  if (
    !isDataStale &&
    (widgetData.days !== days || widgetData.data !== grid.data || widgetData.ratings !== grid.ratings)
  ) {
    setWidgetData({ days, data: grid.data, ratings: grid.ratings });
  }

  // A day in a year heatmap opens that day. It used to jump to the day's week,
  // which was the closest thing to a day view before one existed.
  const handleDayClick = (date: Date) => router.push(`/day/${localDateKey(date)}`);

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 11 }, (_, i) => currentYear - 5 + i);

  return (
    <div className="flex h-full min-w-0 flex-col overflow-x-hidden">
      <AppHeader
        app={trackerApp}
        mobileMenuItems={
          <>
            <DropdownMenuItem onClick={() => setIsManageActivitiesOpen(true)}>
              <Timer aria-hidden />
              Manage activities
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setIsManageMoodsOpen(true)}>
              <SmilePlus aria-hidden />
              Manage moods
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setIsFillYearOpen(true)}>
              <MoonStar aria-hidden />
              Fill a year with sleep
            </DropdownMenuItem>
          </>
        }
        actions={
          <>
            <ManageActivitiesDialog />
            <ManageMoodsDialog />
            <button type="button" onClick={() => setIsFillYearOpen(true)} aria-label="Fill a year with sleep" title="Fill a year with sleep" className={HEADER_ACTION}>
              <MoonStar className="size-[17px]" aria-hidden />
              <span className="max-xl:hidden">Fill a year</span>
            </button>
          </>
        }
      />

      <ManageActivitiesDialog open={isManageActivitiesOpen} onOpenChange={setIsManageActivitiesOpen} hideTrigger />
      <ManageMoodsDialog open={isManageMoodsOpen} onOpenChange={setIsManageMoodsOpen} hideTrigger />
      <FillYearDialog open={isFillYearOpen} onOpenChange={setIsFillYearOpen} activities={activityTypes} onFilled={history.record} />

      {/* Drawn over the header's own bottom line, so a phone's title and tabs read as
          one bar with the line under both. */}
      <div className="relative z-20 -mt-px flex shrink-0 items-center justify-between gap-4 border-b border-border bg-background px-4 sm:mt-0 sm:h-[54px] sm:items-end sm:px-6">
        <nav aria-label="View" className="flex w-full sm:-ml-3 sm:w-auto">
          {TRACKER_TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              aria-current={view === id ? "page" : undefined}
              className={cn(
                "relative flex h-11 flex-1 items-center justify-center gap-2 font-heading text-base leading-none font-semibold whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:flex-none sm:px-6",
                view === id ? "text-app" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-[17px]" aria-hidden />
              {label}
              {view === id && (
                <motion.span
                  layoutId="tracker-tab-underline"
                  transition={reduce ? { duration: 0 } : SPRING_SOFT}
                  className="absolute inset-x-0 -bottom-px h-0.5 bg-app"
                />
              )}
            </button>
          ))}
        </nav>
        {view === "week" ? (
          <div className="hidden items-center self-center sm:flex">
            <UndoButton enabled={history.canUndo} onClick={history.undo} />
            <UndoButton redo enabled={history.canRedo} onClick={history.redo} />
            <WeekNavigator currentDate={currentDate} onDateChange={setCurrentDate} />
          </div>
        ) : null}
      </div>

      <div className="skeleton-settle-in min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain pb-[var(--mobile-bottom-fab-clearance)] sm:pb-10">
        <div className="mx-auto max-w-7xl px-3 pt-4 sm:px-6 sm:pt-5">
          {/* Week View */}
          {visited.has("week") && (
            <div className={cn(panel, view !== "week" && "hidden")} style={panelStyle}>
              {grid.isLoading ? (
                <WeekViewSkeleton />
              ) : (
                <div className={cn("min-w-0 transition-opacity duration-150", isDataStale && "opacity-70")}>
                  <StarterOffer />
                  <WeekGridFrame
                    onStep={stepWeek}
                    toolbar={
                      <ActivityToolbar
                        activities={activityTypes.map((a) => ({ name: a.name ?? "", color: a.color ?? "teal" }))}
                        active={activeActivity}
                        onSelect={setActiveActivity}
                      />
                    }
                  >
                    <TimeGrid
                      days={days}
                      data={grid.data}
                      colorMap={activityColorMap}
                      brush={activeActivity}
                      onPaint={history.setCell}
                      onStroke={history.startStroke}
                      ratings={grid.ratings}
                      onRate={history.setRating}
                      moods={moods}
                    />
                  </WeekGridFrame>

                  {/* Below the full-width grid: analytics on the left, the journal
                      as a sticky readable column on the right (stacks on mobile). */}
                  <div {...swipeWeek} className="mt-6 grid gap-6 [touch-action:pan-y] lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
                    <section className="min-w-0">
                      <WeekWidgets days={widgetData.days} data={widgetData.data} colorMap={activityColorMap} categoryMap={activityCategoryMap} ratings={widgetData.ratings} moods={moods} />
                    </section>

                    <section className="min-w-0 lg:sticky lg:top-5 lg:self-start">
                      <WeekJournalDiary weekStart={days[0]} />
                    </section>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Year Activity Heatmap */}
          {visited.has("activity") && (
            <div className={cn(panel, view !== "activity" && "hidden")} style={panelStyle}>
              <YearActivityGrid
                active={view === "activity"}
                year={selectedYear}
                onDayClick={handleDayClick}
                // Only while it shows: each painted hour would otherwise draw the hidden year again.
                optimisticTimeLogs={view === "activity" ? grid.optimisticTimeLogs : undefined}
                headerLeft={
                  <YearSelect years={years} value={selectedYear} onChange={setSelectedYear} />
                }
              />
            </div>
          )}

          {/* Year Rating Heatmap */}
          {visited.has("mood") && (
            <div className={cn(panel, view !== "mood" && "hidden")} style={panelStyle}>
              <YearRatingGrid
                active={view === "mood"}
                year={selectedYear}
                onDayClick={handleDayClick}
                moods={moods}
                optimisticRatings={view === "mood" ? grid.optimisticRatings : undefined}
                optimisticTimeLogs={view === "mood" ? grid.optimisticTimeLogs : undefined}
                headerLeft={
                  <YearSelect years={years} value={selectedYear} onChange={setSelectedYear} />
                }
              />
            </div>
          )}
        </div>
      </div>

      {view === "week" ? (
        <PhoneFloat align="center">
          <div className="flex items-center gap-1.5">
            <UndoButton floating enabled={history.canUndo} onClick={history.undo} />
            <WeekNavigator currentDate={currentDate} onDateChange={setCurrentDate} pill />
            <UndoButton floating redo enabled={history.canRedo} onClick={history.redo} />
          </div>
        </PhoneFloat>
      ) : null}
    </div>
  );
}
