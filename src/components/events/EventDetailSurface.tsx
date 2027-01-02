"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { differenceInCalendarDays, format } from "date-fns";
import { ArrowLeft, ArrowUpRight, ListPlus, Pencil, Plus, SkipForward, Tag as TagIcon, Trash2 } from "lucide-react";

import { AppHeader } from "@/components/AppHeader";
import { BackLink } from "@/components/shell/BackLink";
import { EmptyState } from "@/components/shell/EmptyState";
import { EntityTile } from "@/components/shell/EntityTile";
import { PhoneFloat } from "@/components/shell/MainButton";
import { SectionLabel } from "@/components/shell/SectionLabel";
import { EventDetailLoadingSkeleton } from "@/components/skeletons/EventDetailLoadingSkeleton";
import { DuePill } from "@/components/events/EventFacts";
import { EventHeatmap } from "@/components/events/EventHeatmap";
import { EventLogNow } from "@/components/events/EventLogNow";
import { EventScheduleDialog } from "@/components/events/EventScheduleDialog";
import { EventUnitField } from "@/components/events/EventUnitField";
import { EventSubjectField } from "@/components/events/EventSubjectField";
import { OccurrenceLog } from "@/components/events/OccurrenceLog";
import { LinkedFrom } from "@/components/links/LinkedFrom";
import { RefField } from "@/components/links/RefField";
import { SelectedTagPills } from "@/components/tags/SelectedTagPills";
import { TagSelector } from "@/components/tags/TagSelector";
import { useToast } from "@/components/toast/ToastProvider";
import { buttonVariants } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useDebouncedSave } from "@/hooks/use-debounced-save";
import { useCachedQuery } from "@/hooks/use-cached-query";
import { useOptimisticTagIds } from "@/hooks/use-entity-tags";
import { useSettled } from "@/hooks/use-settled";
import { useAllTags } from "@/hooks/use-tags";
import { canSkip, useSkipEvent } from "@/hooks/use-skip-event";
import { useAmounts, useEvent, useEventMaterializer, useOccurrences, useOpenEventTasks, useSubjectLabels, useThingAggregates } from "@/hooks/use-events";
import { generateTaskForEvent } from "@/lib/events/materialize";
import { eventStanding, taskLead, updateEvent, type EventItem } from "@/lib/events/events";
import { describeGap, formatAmount } from "@/lib/events/recall";
import { describeSchedule, formatSchedule } from "@/lib/events/schedule";
import { reconcileEntityRefs } from "@/lib/links/links";
import { useTrashAction } from "@/hooks/use-trash-action";
import { dispatchOpenEntity } from "@/components/links/EntityRefNode";
import { getApp } from "@/lib/shared/apps";
import { stripRefs } from "@/lib/links/tokens";
import { cn, formatRelativeTime } from "@/lib/shared/utils";

const eventsApp = getApp("events");

const PAGE = "skeleton-settle-in mx-auto max-w-2xl px-[var(--app-gutter-x)] pt-[18px] pb-[calc(var(--mobile-bottom-fab-clearance)+1rem)] sm:pt-7 sm:pb-16 lg:max-w-7xl";
const COLUMNS = "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:items-start lg:gap-10";
const ACTION = "inline-flex h-[46px] items-center justify-center gap-2 rounded-full border border-app/40 px-3 text-[15px] font-medium whitespace-nowrap outline-none transition-colors hover:bg-app-tint focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-[18px] [&_svg]:shrink-0 [&_svg]:text-app";

export function EventDetailSurface() {
  const pathname = usePathname();
  // From the path, not the route's params: one prerendered shell serves every
  // event id, which is what lets an event never opened online open offline (see
  // the fallbacks in sw.ts). Params would come from the shell's own payload and
  // pin every URL to the shell's id.
  const id = decodeURIComponent(pathname.split("/")[2] ?? "");
  const { event, isLoading } = useEvent(id);
  useEventMaterializer();
  // Read here rather than below, so the page waits for its row of tags instead of
  // making room for it once everything else is in place.
  const { data: links, isLoading: loadingLinks } = useCachedQuery<{ entity_id: string; tag_id: string }>(
    "SELECT entity_id, tag_id FROM entity_tags WHERE entity_id = ?",
    [id],
  );
  const { isLoading: loadingTags } = useAllTags();
  const hasTags = useSettled(loadingLinks || loadingTags);

  if (isLoading || !hasTags) return <EventDetailLoadingSkeleton />;
  if (event) return <EventDetail event={event} tagIds={links.map((link) => link.tag_id)} />;
  // Not an event block → it's another entity logged against (note/bookmark/…).
  return <SubjectDetail subjectId={id ?? ""} />;
}

function EventDetail({ event, tagIds }: { event: EventItem; tagIds: string[] }) {
  const router = useRouter();
  const trash = useTrashAction();
  const { toast } = useToast();
  // The event may track an external subject — its log lives on that entity.
  const subjectId = event.subjectId ?? event.id;
  const subjectKind = event.subjectKind ?? "event";
  const aggregates = useThingAggregates();
  const { occurrences } = useOccurrences({ thingId: subjectId, limit: 400 });
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [title, setTitle] = useState(event.title);
  const { focusedRef, schedule, flush } = useDebouncedSave();
  const [selectedTagIds, setSelectedTagIds] = useOptimisticTagIds(tagIds);

  const placeSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const o of occurrences) if (o.place) set.add(o.place);
    if (event.defaultPlace) set.add(event.defaultPlace);
    return [...set].sort();
  }, [occurrences, event.defaultPlace]);

  const now = new Date();
  const s = event.schedule;
  const openTasks = useOpenEventTasks(useMemo(() => [event], [event]));
  const { stats, next, due } = eventStanding(event, aggregates.get(subjectId), openTasks.get(event.id), now);
  const lastAtDate = stats.lastAt ? new Date(stats.lastAt) : null;
  const skip = useSkipEvent();

  const commitTitle = () =>
    flush(() => {
      void updateEvent(event.id, { title });
      void reconcileEntityRefs(event.id, [title]);
    });

  const removeEvent = () => {
    trash("event", event.id, stripRefs(event.title) || "Untitled event");
    router.push("/events");
  };

  const makeTask = async () => {
    if (await generateTaskForEvent(event.id)) toast({ message: "Task added" });
    else toast({ message: "Name the event first, then make a task.", kind: "failed" });
  };

  const logProps = { subjectId, subjectKind, defaultPlace: event.defaultPlace, placeSuggestions, unit: event.unit };

  return (
    <>
      <AppHeader
        app={eventsApp}
        back="/events"
        actions={
          <>
            <button
              type="button"
              onClick={removeEvent}
              aria-label="Delete event"
              title="Delete event"
              className="grid size-10 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Trash2 className="size-[18px]" />
            </button>
            <EventLogNow {...logProps} variant="main" />
          </>
        }
        mobileMenuItems={
          <DropdownMenuItem variant="destructive" onClick={removeEvent}>
            <Trash2 />
            Delete event
          </DropdownMenuItem>
        }
      />

      <div className={PAGE}>
        <BackLink to="/events" className="mb-4" />
        <div className={COLUMNS}>
          {/* ── LEFT: overview ── */}
          <div className="min-w-0">
            {/* Without a schedule the line under the title already says so. */}
            {s ? (
              <p className="text-sm text-app">
                {event.active ? "Scheduled" : "Paused"}, {formatSchedule(s).replace(/^./, (first) => first.toLowerCase())}
              </p>
            ) : null}
            <RefField
              value={title}
              singleLine
              excludeId={event.id}
              ariaLabel="Event title"
              placeholder="What happens…"
              onFocus={() => {
                focusedRef.current = true;
              }}
              onChange={(v) => {
                setTitle(v);
                schedule(() => {
                  void updateEvent(event.id, { title: v });
                  void reconcileEntityRefs(event.id, [v]);
                });
              }}
              onCommit={commitTitle}
              onBlur={commitTitle}
              className={cn(TITLE, "bg-transparent", !event.active && "line-through")}
            />

            <div className="mt-3 flex min-h-11 flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[15px] text-muted-foreground sm:min-h-8">
              <span>{lastAtDate ? `Last logged ${formatRelativeTime(lastAtDate)}` : "Never logged"}</span>
              {due ? <DuePill due={due} /> : null}
              <TagSelector
                selectedTagIds={selectedTagIds}
                onSelectedTagIdsChange={(ids) => {
                  setSelectedTagIds(ids);
                  void updateEvent(event.id, { tags: ids });
                }}
                showSelectedTags={false}
                triggerProps={{ "aria-label": "Tags", title: "Tags" }}
                triggerContent={<TagIcon className="size-4" />}
                triggerClassName="grid size-11 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:size-8"
              />
            </div>
            <SelectedTagPills tagIds={selectedTagIds} className="mt-1" />

            <p className="mt-3 font-serif text-base leading-normal text-muted-foreground">
              {describeSchedule({ schedule: s, daysBefore: taskLead(event), active: event.active }, next)}
            </p>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <GapStat days={stats.expectedGapDays} />
              {next ? (
                <Stat label="Next due" value={dayName(next, now)} warn={due?.tone === "late"} />
              ) : (
                <Stat label="Last logged" value={lastAtDate ? dayName(lastAtDate, now) : "Never"} warn={due?.tone === "late"} />
              )}
            </div>
            {event.unit ? <Amounts subjectId={subjectId} unit={event.unit} /> : null}

            <EventHeatmap dates={occurrences.map((o) => o.at)} className="mt-2.5" />

            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              {canSkip(event) ? (
                <button type="button" onClick={() => void skip(event.id)} title="Pass over the next round, with nothing logged" className={ACTION}>
                  <SkipForward />
                  Skip this time
                </button>
              ) : null}
              <button type="button" onClick={() => void makeTask()} title="Add a one-off task to your task list for this event" className={ACTION}>
                <ListPlus />
                Make a task
              </button>
              <button type="button" onClick={() => setScheduleOpen(true)} className={cn(ACTION, canSkip(event) && "col-span-2")}>
                {s ? <Pencil /> : <Plus />}
                {s ? "Edit schedule" : "Add schedule"}
              </button>
            </div>

            <div className="mt-2.5 grid gap-2.5">
              <EventUnitField event={event} />
              <EventSubjectField event={event} />
            </div>
          </div>

          {/* ── RIGHT: the log ── */}
          <LogColumn count={stats.count}>
            <OccurrenceLog subjectId={subjectId} placeSuggestions={placeSuggestions} unit={event.unit} />
            <LinkedFrom targetId={event.id} className="mt-4 min-h-11 text-sm sm:min-h-8" />
          </LogColumn>
        </div>
      </div>

      <EventScheduleDialog key={event.id} event={event} open={scheduleOpen} onOpenChange={setScheduleOpen} />

      <PhoneFloat>
        <EventLogNow {...logProps} variant="main" />
      </PhoneFloat>
    </>
  );
}

/**
 * Detail view when the id is NOT an event block — a note/bookmark/task/quote
 * you've logged against. Brief entity header + the same recall (stats, heatmap,
 * occurrence log) as an event, minus scheduling. Subject kind comes from its
 * occurrences; the title/label is read-only (edited in the entity's own app).
 */
function SubjectDetail({ subjectId }: { subjectId: string }) {
  const router = useRouter();
  const aggregates = useThingAggregates();
  const { occurrences, isLoading } = useOccurrences({ thingId: subjectId, limit: 400 });
  const kind = occurrences[0]?.subjectKind ?? null;

  // A subject only lives in Events through its occurrences. Once the last one is
  // deleted it has no timeline (and no card), so return to the grid rather than
  // showing "not found". Only redirect if it *had* occurrences — never on a
  // brand-new event whose block hasn't synced into `useEvent` yet.
  const [everHadOccurrences, setEverHadOccurrences] = useState(false);
  if (occurrences.length > 0 && !everHadOccurrences) setEverHadOccurrences(true);
  useEffect(() => {
    if (!isLoading && everHadOccurrences && occurrences.length === 0) router.replace("/events");
  }, [isLoading, everHadOccurrences, occurrences.length, router]);
  const subjectList = useMemo(() => (kind ? [{ id: subjectId, kind }] : []), [subjectId, kind]);
  const labels = useSubjectLabels(subjectList);
  const label = labels.get(subjectId) ?? "";

  const placeSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const o of occurrences) if (o.place) set.add(o.place);
    return [...set].sort();
  }, [occurrences]);

  const now = new Date();
  const { stats, due } = eventStanding(null, aggregates.get(subjectId), null, now);
  const lastAtDate = stats.lastAt ? new Date(stats.lastAt) : null;

  if (isLoading) return <EventDetailLoadingSkeleton />;
  // Empty after having had occurrences → redirecting to the grid (show the
  // skeleton meanwhile); empty from the start → a genuinely unknown id.
  if (!kind || occurrences.length === 0) return everHadOccurrences ? <EventDetailLoadingSkeleton /> : <NotFound />;

  const app = getApp(`${kind}s`);
  const kindLabel = kind.charAt(0).toUpperCase() + kind.slice(1);
  const logProps = { subjectId, subjectKind: kind, placeSuggestions };

  return (
    <>
      <AppHeader app={eventsApp} back="/events" actions={<EventLogNow {...logProps} variant="main" />} />

      <div className={PAGE}>
        <BackLink to="/events" className="mb-4" />
        <div className={COLUMNS}>
          {/* ── LEFT: overview ── */}
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <EntityTile app={app.id} icon={app.icon} />
              <span className="text-sm text-muted-foreground">{kindLabel}, logged here</span>
            </div>
            <h1 className={cn(TITLE, "break-words")}>{label || "Untitled"}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-2.5 text-[15px] text-muted-foreground">
              <span>{lastAtDate ? `Last logged ${formatRelativeTime(lastAtDate)}` : "Never logged"}</span>
              {due ? <DuePill due={due} /> : null}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <GapStat days={stats.expectedGapDays} />
              <Stat label="Last logged" value={lastAtDate ? dayName(lastAtDate, now) : "Never"} warn={due?.tone === "late"} />
            </div>

            <EventHeatmap dates={occurrences.map((o) => o.at)} className="mt-2.5" />

            <button type="button" onClick={() => dispatchOpenEntity(kind, subjectId)} className={cn(ACTION, "mt-2.5 w-full")}>
              <ArrowUpRight />
              Open {kind}
            </button>
          </div>

          {/* ── RIGHT: the log ── */}
          <LogColumn count={stats.count}>
            <OccurrenceLog subjectId={subjectId} placeSuggestions={placeSuggestions} />
            <LinkedFrom targetId={subjectId} className="mt-4 min-h-11 text-sm sm:min-h-8" />
          </LogColumn>
        </div>
      </div>

      <PhoneFloat>
        <EventLogNow {...logProps} variant="main" />
      </PhoneFloat>
    </>
  );
}

const TITLE = "mt-1 w-full font-heading text-[38px] leading-[1.05] font-bold tracking-tight text-foreground sm:text-[46px]";

/** A date as a stat: the name of the day when it is close, the date when it isn't. */
function dayName(date: Date, now: Date): string {
  const days = differenceInCalendarDays(date, now);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  return format(date, date.getFullYear() === now.getFullYear() ? "d MMM" : "d MMM yyyy");
}

function LogColumn({ count, children }: { count: number; children: ReactNode }) {
  return (
    <div className="mt-7 min-w-0 lg:mt-0">
      <SectionLabel count={count} className="mb-2.5">
        Log
      </SectionLabel>
      {children}
    </div>
  );
}

/** What the entries add up to. Nothing until one has an amount. */
function Amounts({ subjectId, unit }: { subjectId: string; unit: string }) {
  const { entries, year, total } = useAmounts(subjectId);
  if (entries === 0) return null;
  return (
    <div className="mt-2.5 grid grid-cols-2 gap-2.5">
      <Stat label="Last 12 months" value={formatAmount(year, unit)} />
      <Stat label="Average" value={formatAmount(total / entries, unit)} sub={`of ${entries}`} />
      <div className="col-span-2 flex items-baseline justify-between rounded-[18px] border border-border bg-card px-4 py-3 text-[13px] text-muted-foreground">
        In all
        <span className="font-heading text-[19px] leading-none font-bold text-foreground">{formatAmount(total, unit)}</span>
      </div>
    </div>
  );
}

function GapStat({ days }: { days: number | null }) {
  const gap = days != null ? describeGap(days) : null;
  return <Stat label="Usual gap" value={gap?.n ?? "—"} sub={gap?.unit} />;
}

function Stat({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className="rounded-[18px] border border-border bg-card px-4 py-3.5">
      <div className="text-[13px] text-muted-foreground">{label}</div>
      <div className={cn("mt-1.5 font-heading text-[25px] leading-[1.1] font-bold", warn && "text-red-700 dark:text-red-300")}>
        {value}
        {sub ? <span className="ml-1.5 font-serif text-[15px] font-normal text-muted-foreground">{sub}</span> : null}
      </div>
    </div>
  );
}

function NotFound() {
  return (
    <>
      <AppHeader app={eventsApp} back="/events" />
      <div className={PAGE}>
        <EmptyState
          className="min-h-72"
          action={
            <Link href="/events" className={buttonVariants({ size: "lg" })}>
              <ArrowLeft />
              All events
            </Link>
          }
        >
          This event isn&apos;t here. It may have been deleted.
        </EmptyState>
      </div>
    </>
  );
}
