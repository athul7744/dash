"use client";

/**
 * One calendar day, across every app.
 *
 * Tracker is the only app with no per-entity anchor — its rows are keyed by date
 * rather than by an id — so the day itself is the join. This page is the reader:
 * what you wrote, what you tracked, what you meant to do, what you logged and
 * what you saved, for a single `yyyy-MM-dd`. Writing leads, because it is the
 * one thing here you come to *do* rather than to read.
 *
 * Sections stay separate on purpose. Tracker's timestamps are UTC-naive while
 * everything else is a real instant, so interleaving them into one chronological
 * feed would order them wrongly by the viewer's UTC offset (see `day-keys.ts`).
 */

import { useMemo, useState, ViewTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { addDays, format, isValid, parseISO } from "date-fns";
import { ChevronDown, ChevronLeft, ChevronRight, Flag, X } from "lucide-react";

import { AppHeader } from "@/components/AppHeader";
import { SectionLabel } from "@/components/shell/SectionLabel";
import { EMPTY_HOUR_CLASS, TimeGrid } from "@/components/tracker/TimeGrid";
import { TagColorMark } from "@/components/tags/TagColorMark";
import { useAllTags } from "@/hooks/use-tags";
import { itemColor } from "@/lib/shared/item-colors";
import { tagColors } from "@/lib/tasks/colors";
import { EntityList, EntityRow } from "@/components/links/EntityRow";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ActivityToolbar } from "@/components/tracker/ActivityToolbar";
import { UndoButton } from "@/components/tracker/UndoButton";
import { DailyJournalEntry } from "@/components/journal/DailyJournalEntry";
import { HighlightDialog } from "@/components/day/HighlightDialog";
import { DayBodySkeleton } from "@/components/skeletons/DayLoadingSkeleton";
import { MoodPicker } from "@/components/dashboard/MoodPicker";
import { useCurrentUserId } from "@/hooks/use-current-user-id";
import { useGridHistory, useUndoKeys } from "@/hooks/use-grid-history";
import { useDayCaptures, useDayOccurrences, useDayTasks } from "@/hooks/use-day";
import { useSubjectLabels } from "@/hooks/use-events";
import { useDayHighlights } from "@/hooks/use-highlights";
import { useOnThisDay } from "@/hooks/use-on-this-day";
import { useJournalEntryDays } from "@/hooks/use-journal";
import { useSettled } from "@/hooks/use-settled";
import { useBacklinks, useLinkedTargets } from "@/hooks/use-links";
import { useTimeGrid } from "@/hooks/use-time-grid";
import { getDueDateInfo } from "@/lib/tasks/tasks";
import { stripRefs } from "@/lib/links/tokens";
import { SpriteIcon } from "@/components/notes/SpriteIcon";
import { OnThisDay } from "@/components/day/OnThisDay";
import { useToast } from "@/components/toast/ToastProvider";
import { deleteHighlight, restoreHighlight, type Highlight } from "@/lib/highlights/highlights";
import { SelectedTagPills } from "@/components/tags/SelectedTagPills";
import { dayApp } from "@/lib/shared/destinations";
import { systemPageId } from "@/lib/notes/system-pages";
import { localDateKey } from "@/lib/tracker/day-keys";
import { cn } from "@/lib/shared/utils";
import { summarizeDay } from "@/lib/tracker/day-summary";
import { COLOR_HEX } from "@/components/tracker/widgets/types";

const NAV_BUTTON =
  "relative grid h-11 w-[42px] place-items-center rounded-xl text-foreground/80 outline-none transition-[color,background-color,scale] hover:bg-accent active:scale-85 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

/** One part of the day, headed in the accent of the app it comes from. */
function Section({ title, app, count, action, children }: { title: string; app: string; count?: number; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <SectionLabel app={app} count={count} action={action} className="mb-3">
        {title}
      </SectionLabel>
      {children}
    </section>
  );
}

/**
 * A highlight across the top of its day, on its tag's colour. Pressing it opens the
 * editor: this is already the day it is on, so a link there would go nowhere.
 */
function HighlightBanner({ highlight, onEdit, onRemove }: { highlight: Highlight; onEdit: () => void; onRemove: () => void }) {
  const { tags: allTags } = useAllTags();
  const colors = tagColors(highlight.tagIds, allTags);

  return (
    <div
      data-app="year"
      className={cn("relative flex items-center gap-3 rounded-2xl py-1 pr-1 pl-4", colors.length === 0 && "bg-app-tint")}
      style={colors.length > 0 ? { backgroundColor: `color-mix(in oklab, ${itemColor(colors[0]).hex} 16%, var(--card))` } : undefined}
    >
      {/* Under the pills and the remove button, which have places of their own to go. */}
      <button
        type="button"
        onClick={onEdit}
        aria-label={`Edit ${highlight.title}`}
        className="absolute inset-0 rounded-2xl outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring"
      />
      <span className="pointer-events-none relative shrink-0">
        {highlight.emoji ? (
          <SpriteIcon name={highlight.emoji} size={20} />
        ) : colors.length > 0 ? (
          <TagColorMark colors={colors} size={15} />
        ) : (
          <Flag className="size-[17px] text-app" aria-hidden />
        )}
      </span>
      <div className="pointer-events-none relative min-w-0 flex-1 py-2">
        <p className="font-heading text-base leading-tight font-semibold">{highlight.title}</p>
        {highlight.note ? <p className="mt-0.5 line-clamp-2 font-serif text-[15px] leading-snug text-foreground/80">{highlight.note}</p> : null}
      </div>
      <SelectedTagPills tagIds={highlight.tagIds} max={2} linked className="relative max-w-[45%] shrink-0 justify-end" />
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${highlight.title}`}
        className="relative grid size-11 shrink-0 place-items-center rounded-xl text-foreground/70 outline-none transition-colors hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}

export function DaySurface() {
  const pathname = usePathname();
  const router = useRouter();

  // Read from the path rather than the route's params, so the one prerendered
  // `/day` shell can serve `/day/<any date>` — which is what lets an unvisited
  // date open offline (see next.config.ts). Bare `/day` means today.
  //
  // An unreadable date reads as today rather than an error page: the URL is
  // something other surfaces build, and a wrong one shouldn't be a dead end.
  const dateParam = pathname.split("/")[2];
  const date = useMemo(() => {
    const parsed = dateParam ? parseISO(dateParam) : new Date();
    return isValid(parsed) ? parsed : new Date();
  }, [dateParam]);
  const dateKey = localDateKey(date);
  const days = useMemo(() => [date], [date]);

  const grid = useTimeGrid(days);
  const history = useGridHistory(grid);
  useUndoKeys(history);
  const [activeActivity, setActiveActivity] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const isToday = dateKey === localDateKey(new Date());
  const tasks = useDayTasks(dateKey);
  // A task finished on the day it was due is in both lists; it shows once, as done.
  const due = tasks.due.filter((task) => !tasks.completed.some((done) => done.id === task.id));
  const { occurrences, isLoading: loadingOccurrences } = useDayOccurrences(dateKey);
  const captures = useDayCaptures(dateKey);
  const subjectLabels = useSubjectLabels(
    useMemo(() => occurrences.map((occurrence) => ({ id: occurrence.thingId, kind: occurrence.subjectKind })), [occurrences]),
  );

  // The journal page this day owns: the anchor a `[[day]]` reference points at,
  // and the row that says whether anything was written here. Without the second,
  // a day with an entry still opens on the empty prompt.
  const userId = useCurrentUserId();
  const journalPageId = userId ? systemPageId(userId, "journal", dateKey) : null;
  const hasJournalEntry = useJournalEntryDays(days).has(dateKey);
  const linkedJournals = useLinkedTargets(
    useMemo(() => (userId ? [systemPageId(userId, "journal", dateKey)] : []), [userId, dateKey]),
  );
  const linkedFrom = useBacklinks(journalPageId);

  const summary = useMemo(
    () =>
      summarizeDay(dateKey, (hourKey) => {
        const cell = grid.data.get(hourKey);
        if (!cell?.activityName) return null;
        return { activity: cell.activityName, hex: COLOR_HEX[grid.colorMap[cell.activityName]] || "#6b7280" };
      }),
    [dateKey, grid.data, grid.colorMap],
  );

  const { highlights, isLoading: loadingHighlights } = useDayHighlights(dateKey);
  const pastDays = useOnThisDay(dateKey);
  // The day shows whole: an unread day would say nothing was tracked, and each part
  // landing on its own would push the ones below it down.
  const isReady = useSettled(grid.isLoading || tasks.isLoading || captures.isLoading || loadingOccurrences || loadingHighlights || pastDays.isLoading);
  const { toast } = useToast();
  const [highlightOpen, setHighlightOpen] = useState(false);
  const [editingHighlight, setEditingHighlight] = useState<Highlight | null>(null);

  const openHighlight = (event: Highlight | null) => {
    setEditingHighlight(event);
    setHighlightOpen(true);
  };

  // Deleting keeps the record in hand so Undo can re-insert it with the same id
  // and rank — the app's reversible-delete pattern, not a confirm dialog.
  const removeHighlight = (event: Highlight) => {
    void deleteHighlight(event.id).then(() => {
      const { id, sortRank, ...content } = event;
      toast({
        kind: "gone",
        message: `Removed “${event.title}”`,
        actionLabel: "Undo",
        onAction: () => void restoreHighlight(id, content, sortRank),
      });
    });
  };

  const step = (delta: number) => router.push(`/day/${localDateKey(addDays(date, delta))}`, {
    transitionTypes: [delta < 0 ? "day-prev" : "day-next"],
  });

  return (
    <>
      <AppHeader app={dayApp} />

      <ViewTransition
        enter={{ "day-prev": "day-prev", "day-next": "day-next", default: "none" }}
        exit={{ "day-prev": "day-prev", "day-next": "day-next", default: "none" }}
        default="none"
      >
      <div className="skeleton-settle-in mx-auto max-w-3xl space-y-[26px] px-[var(--app-gutter-x)] pt-[18px] pb-[var(--mobile-bottom-fab-clearance)] sm:pt-7 sm:pb-16">
        <header className="flex items-center gap-1">
          {/* The date itself is the picker: two arrows alone make last month a
              dozen clicks. */}
          <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
            <PopoverTrigger className="group mr-auto -ml-2 min-w-0 rounded-xl px-2 py-1 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
              <h2 className="font-heading text-[34px] leading-[1.05] font-bold tracking-tight sm:text-[40px]">{format(date, "EEEE")}</h2>
              <p className="flex items-center gap-1.5 font-serif text-base leading-normal text-muted-foreground">
                {format(date, "d MMMM yyyy")}
                <ChevronDown className="size-4" aria-hidden />
              </p>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={date}
                defaultMonth={date}
                onSelect={(picked) => {
                  setPickerOpen(false);
                  if (picked) router.push(`/day/${localDateKey(picked)}`);
                }}
              />
            </PopoverContent>
          </Popover>

          {/* Day navigation, with the highlight flag at its head: marking a day
              belongs with moving between them. */}
          <div className="flex shrink-0 items-center">
            {!isToday ? (
              <button
                type="button"
                onClick={() => router.push(`/day/${localDateKey(new Date())}`)}
                className={cn(NAV_BUTTON, "w-auto px-2.5 text-sm font-medium")}
              >
                Today
              </button>
            ) : null}
            <button
              type="button"
              data-app="year"
              onClick={() => openHighlight(null)}
              aria-label="Mark a highlight"
              title="Mark a highlight"
              className={cn(NAV_BUTTON, "text-app hover:text-app")}
            >
              <Flag className="size-5" fill={highlights.length > 0 ? "currentColor" : "none"} aria-hidden />
              {highlights.length > 1 ? (
                <span className="absolute top-0.5 right-0 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-app px-1 text-xs leading-none font-semibold text-on-app tabular-nums">
                  {highlights.length}
                </span>
              ) : null}
            </button>
            <button type="button" onClick={() => step(-1)} aria-label="Previous day" title="Previous day" className={NAV_BUTTON}>
              <ChevronLeft className="size-[22px]" aria-hidden />
            </button>
            <button type="button" onClick={() => step(1)} aria-label="Next day" title="Next day" className={NAV_BUTTON}>
              <ChevronRight className="size-[22px]" aria-hidden />
            </button>
          </div>
        </header>

        {isReady ? (<>
        {highlights.length > 0 ? (
          <div role="group" aria-label="Highlights" className="space-y-2">
            {highlights.map((highlight) => (
              <HighlightBanner
                key={highlight.id}
                highlight={highlight}
                onEdit={() => openHighlight(highlight)}
                onRemove={() => removeHighlight(highlight)}
              />
            ))}
          </div>
        ) : null}

        <Section title="Journal" app="journal">
          <DailyJournalEntry
            date={date}
            placeholder="Write about this day…"
            hasEntry={hasJournalEntry}
            isLinked={!!userId && linkedJournals.has(systemPageId(userId, "journal", dateKey))}
          />
        </Section>

        {pastDays.days.length > 0 ? (
          <Section title="On this day" app="year">
            <OnThisDay days={pastDays.days} />
          </Section>
        ) : null}

        <Section title="The day" app="day">
          <div className="rounded-[18px] border border-border bg-card p-4">
            <MoodPicker dateKey={dateKey} prompt="How was it?" className="-ml-1" />
            <div className="mt-3.5 flex items-baseline gap-2">
              <span className="font-heading text-[40px] leading-none font-bold tabular-nums">{summary.totalHours}</span>
              <span className="font-serif text-base text-muted-foreground">
                {summary.totalHours === 1 ? "hour tracked" : "hours tracked"}
              </span>
            </div>
            {/* The whole day as one bar, so the untracked part shows as well. */}
            <div aria-hidden className="mt-3.5 flex h-3 gap-0.5 overflow-hidden rounded-md">
              {summary.activities.map((activity) => (
                <span key={activity.name} style={{ flexGrow: activity.count, flexBasis: 0, backgroundColor: activity.hex }} />
              ))}
              {summary.totalHours < 24 ? <span className={EMPTY_HOUR_CLASS} style={{ flexGrow: 24 - summary.totalHours, flexBasis: 0 }} /> : null}
            </div>
            {summary.activities.length > 0 ? (
              <ul className="mt-3.5 grid grid-cols-2 gap-x-5 gap-y-2 text-sm sm:grid-cols-3">
                {summary.activities.map((activity) => (
                  <li key={activity.name} className="flex min-w-0 items-center gap-2">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: activity.hex }} aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{activity.name}</span>
                    <span className="text-muted-foreground tabular-nums">{activity.count}h</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 font-serif text-base text-muted-foreground">Nothing tracked yet. Pick an activity below and paint its hours.</p>
            )}
          </div>
        </Section>

        <Section
          title="Hours"
          app="tracker"
          action={
            history.canUndo || history.canRedo ? (
              <span className="-my-3 -mr-2 flex">
                <UndoButton enabled={history.canUndo} onClick={history.undo} />
                <UndoButton redo enabled={history.canRedo} onClick={history.redo} />
              </span>
            ) : null
          }
        >
          <div data-app="tracker">
            {/* The same brush the week view paints with, so the gesture carries over. */}
            <div className="mb-3 max-sm:-mr-4">
              <ActivityToolbar
                activities={grid.activityTypes.map((activity) => ({
                  name: activity.name ?? "",
                  color: activity.color ?? "teal",
                }))}
                active={activeActivity}
                onSelect={setActiveActivity}
                phoneRows={1}
              />
            </div>
            {/* No ratings: the mood is in the card above, for this one day. */}
            <TimeGrid
              days={days}
              data={grid.data}
              colorMap={grid.colorMap}
              brush={activeActivity}
              onPaint={history.setCell}
              onStroke={history.startStroke}
              moods={grid.moods}
            />
          </div>
        </Section>

        {due.length > 0 || tasks.completed.length > 0 ? (
          <Section title="Tasks" app="tasks" count={due.length + tasks.completed.length}>
            <EntityList>
              {tasks.completed.map((task) => (
                <li key={task.id}>
                  <EntityRow kind="task" id={task.id} done trailing="done">
                    {stripRefs(task.title ?? "") || "Untitled task"}
                  </EntityRow>
                </li>
              ))}
              {due.map((task) => {
                const info = getDueDateInfo(task.due_date ? new Date(task.due_date) : undefined);
                return (
                  <li key={task.id}>
                    <EntityRow
                      kind="task"
                      id={task.id}
                      done={task.state === "completed"}
                      // How far off it is, red only once it has passed.
                      trailing={task.state === "completed" ? "done" : <span className={cn(info.when === "overdue" && info.text)}>{info.label || "due"}</span>}
                    >
                      {stripRefs(task.title ?? "") || "Untitled task"}
                    </EntityRow>
                  </li>
                );
              })}
            </EntityList>
          </Section>
        ) : null}

        {occurrences.length > 0 ? (
          <Section title="Logged" app="events" count={occurrences.length}>
            <EntityList>
              {occurrences.map((occurrence) => (
                <li key={occurrence.id}>
                  {/* The row opens the subject that was logged, not the log line:
                      an occurrence has no page of its own. */}
                  <EntityRow
                    kind={occurrence.subjectKind ?? "event"}
                    id={occurrence.thingId}
                    trailing={
                      occurrence.at ? <span className="tabular-nums">{format(new Date(occurrence.at), "HH:mm")}</span> : null
                    }
                  >
                    {occurrence.action ? <span className="font-medium">{occurrence.action} </span> : null}
                    {subjectLabels.get(occurrence.thingId) ?? "Something"}
                  </EntityRow>
                </li>
              ))}
            </EntityList>
          </Section>
        ) : null}

        {captures.bookmarks.length + captures.quotes.length + captures.notes.length > 0 ? (
          <Section
            title="Saved"
            app="tags"
            count={captures.bookmarks.length + captures.quotes.length + captures.notes.length}
          >
            <EntityList>
              {captures.notes.map((note) => (
                <li key={note.id}>
                  <EntityRow kind="note" id={note.id} href={`/notes/${note.id}`}>
                    {note.title || "Untitled note"}
                  </EntityRow>
                </li>
              ))}
              {captures.bookmarks.map((bookmark) => (
                <li key={bookmark.id}>
                  <EntityRow kind="bookmark" id={bookmark.id}>
                    {bookmark.title || bookmark.url}
                  </EntityRow>
                </li>
              ))}
              {captures.quotes.map((quote) => (
                <li key={quote.id}>
                  <EntityRow kind="quote" id={quote.id}>
                    {stripRefs(quote.text ?? "") || "Untitled quote"}
                  </EntityRow>
                </li>
              ))}
            </EntityList>
          </Section>
        ) : null}

        {linkedFrom.length > 0 ? (
          <Section title="Linked from" app="graph" count={linkedFrom.length}>
            <EntityList>
              {linkedFrom.map((source) => (
                <li key={`${source.kind}:${source.id}`}>
                  <EntityRow
                    kind={source.kind}
                    id={source.id}
                    href={source.kind === "note" ? `/notes/${source.id}` : undefined}
                  >
                    {source.label}
                  </EntityRow>
                </li>
              ))}
            </EntityList>
          </Section>
        ) : null}
        </>) : <DayBodySkeleton />}
      </div>
      </ViewTransition>

      <HighlightDialog
        open={highlightOpen}
        onOpenChange={(next) => {
          setHighlightOpen(next);
          if (!next) setEditingHighlight(null);
        }}
        date={date}
        event={editingHighlight}
      />
    </>
  );
}
