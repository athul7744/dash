"use client";

import { usePowerSync } from "@powersync/react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { format, startOfWeek, endOfWeek, eachDayOfInterval, getYear } from "date-fns";
import { v4 as uuidv4 } from "uuid";
import { Timer, CalendarDays, Activity, Smile, SmilePlus } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";

import { AppHeader } from "@/components/AppHeader";
import { ActivityToolbar } from "@/components/tracker/ActivityToolbar";
import { TimeGrid } from "@/components/tracker/TimeGrid";
import { ManageActivitiesDialog } from "@/components/tracker/ManageActivitiesDialog";
import { ManageMoodsDialog } from "@/components/tracker/ManageMoodsDialog";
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
import { DEFAULT_ACTIVITIES } from "@/lib/tracker/activities";
import { DEFAULT_MOODS } from "@/lib/tracker/moods";
import { useTimeGrid } from "@/hooks/use-time-grid";
import { localDateKey } from "@/lib/tracker/day-keys";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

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
  const db = usePowerSync();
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
  const [selectedYear, setSelectedYear] = useState(() => getYear(new Date()));
  const [isManageActivitiesOpen, setIsManageActivitiesOpen] = useState(false);
  const [isManageMoodsOpen, setIsManageMoodsOpen] = useState(false);
  const seededRef = useRef(false);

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

  useEffect(() => {
    void getCurrentUserId();
  }, []);

  // Save what is still waiting when the tracker closes; leaving the app altogether
  // is `FlushOnHide`'s.
  useEffect(() => () => {
    void flushAllUpdates();
    void flushAllBlockDocumentPersisters();
  }, []);

  // Seed defaults on first load if the user has no activity types / moods yet
  useEffect(() => {
    if (seededRef.current) return;
    seededRef.current = true;

    (async () => {
      const userId = await getCurrentUserId();

      const existingActivities = await db.getAll("SELECT id FROM activity_types LIMIT 1");
      if (existingActivities.length === 0) {
        for (const a of DEFAULT_ACTIVITIES) {
          await db.execute(
            `INSERT INTO activity_types (id, user_id, name, color, category, created_at) VALUES (?, ?, ?, ?, ?, datetime('now'))`,
            [uuidv4(), userId, a.name, a.color, a.category]
          );
        }
      }

      const existingMoods = await db.getAll("SELECT id FROM moods LIMIT 1");
      if (existingMoods.length === 0) {
        for (const m of DEFAULT_MOODS) {
          await db.execute(
            `INSERT INTO moods (id, user_id, label, color, value, created_at) VALUES (?, ?, ?, ?, ?, datetime('now'))`,
            [uuidv4(), userId, m.label, m.color, m.value]
          );
        }
      }
    })();
  }, [db]);

  // Build the 7-day window based on selected week (Mon–Sun)
  const days = useMemo(() => {
    const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 });
    const weekEnd = endOfWeek(currentDate, { weekStartsOn: 1 });
    return eachDayOfInterval({ start: weekStart, end: weekEnd });
  }, [currentDate]);

  // Cells, ratings and their writes — shared with the Day surface.
  const grid = useTimeGrid(days);
  const { activityTypes, colorMap: activityColorMap, categoryMap: activityCategoryMap, moods } = grid;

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
          </>
        }
        actions={
          <>
            <ManageActivitiesDialog />
            <ManageMoodsDialog />
          </>
        }
      />

      <ManageActivitiesDialog open={isManageActivitiesOpen} onOpenChange={setIsManageActivitiesOpen} hideTrigger />
      <ManageMoodsDialog open={isManageMoodsOpen} onOpenChange={setIsManageMoodsOpen} hideTrigger />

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
          <div className="hidden self-center sm:block">
            <WeekNavigator currentDate={currentDate} onDateChange={setCurrentDate} />
          </div>
        ) : null}
      </div>

      <div className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain pb-[var(--mobile-bottom-fab-clearance)] sm:pb-10">
        <div className="mx-auto max-w-7xl px-3 pt-4 sm:px-6 sm:pt-5">
          {/* Week View */}
          {visited.has("week") && (
            <div className={cn(view !== "week" && "hidden")}>
              {grid.isLoading ? (
                <WeekViewSkeleton />
              ) : (
                <div className={cn("min-w-0 transition-opacity duration-150", isDataStale && "opacity-70")}>
                  {/* Off the right edge on a phone, where the pills scroll away under it. */}
                  <section className="mb-4 max-sm:-mr-3 sm:mb-[18px]">
                    <ActivityToolbar
                      activities={activityTypes.map((a) => ({ name: a.name ?? "", color: a.color ?? "teal" }))}
                      active={activeActivity}
                      onSelect={setActiveActivity}
                    />
                  </section>

                  <TimeGrid
                    days={days}
                    data={grid.data}
                    colorMap={activityColorMap}
                    brush={activeActivity}
                    onPaint={grid.setCell}
                    ratings={grid.ratings}
                    onRate={grid.setRating}
                    moods={moods}
                  />

                  {/* Below the full-width grid: analytics on the left, the journal
                      as a sticky readable column on the right (stacks on mobile). */}
                  <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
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
            <div className={cn(view !== "activity" && "hidden")}>
              <YearActivityGrid
                active={view === "activity"}
                year={selectedYear}
                onDayClick={handleDayClick}
                optimisticTimeLogs={grid.optimisticTimeLogs}
                headerLeft={
                  <YearSelect years={years} value={selectedYear} onChange={setSelectedYear} />
                }
              />
            </div>
          )}

          {/* Year Rating Heatmap */}
          {visited.has("mood") && (
            <div className={cn(view !== "mood" && "hidden")}>
              <YearRatingGrid
                active={view === "mood"}
                year={selectedYear}
                onDayClick={handleDayClick}
                moods={moods}
                optimisticRatings={grid.optimisticRatings}
                optimisticTimeLogs={grid.optimisticTimeLogs}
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
          <WeekNavigator currentDate={currentDate} onDateChange={setCurrentDate} pill />
        </PhoneFloat>
      ) : null}
    </div>
  );
}
