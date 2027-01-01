"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { differenceInCalendarDays, format, isThisYear, isToday, isYesterday, parseISO } from "date-fns";
import { MapPin, Plus, Search } from "lucide-react";

import { AppHeader } from "@/components/AppHeader";
import { CollectionHeading } from "@/components/CollectionHeading";
import { EmptyState } from "@/components/shell/EmptyState";
import { LeavingItem, LeavingItems, PACKED_COLUMNS, PACKED_ROWS } from "@/components/motion/LeavingItems";
import { LoadMoreSentinel } from "@/components/shell/LoadMoreSentinel";
import { TagFilterButton } from "@/components/tags/TagFilterButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EventCard } from "@/components/events/EventCard";
import { NewEventDialog } from "@/components/events/NewEventDialog";
import { SubjectCard } from "@/components/events/SubjectCard";
import { EventsLoadingSkeleton } from "@/components/skeletons/EventsLoadingSkeleton";
import { useEvents, useEventMaterializer, useOccurrences, useOpenEventTasks, useSubjectLabels, useThingAggregates, useThingMonths, useAllOccurrenceSubjects, usePlaceSuggestions } from "@/hooks/use-events";
import { useNewItemParam } from "@/hooks/use-new-item-param";
import { useEntityTags } from "@/hooks/use-entity-tags";
import { useSearchIndexReady } from "@/hooks/use-search-index";
import { searchOccurrences } from "@/lib/search/occurrences";
import { markLike, toHighlightSegments } from "@/lib/search/match-query";
import { dispatchOpenEntity } from "@/components/links/EntityRefNode";
import { eventStanding } from "@/lib/events/events";
import { formatAmount, RECALL_MONTHS } from "@/lib/events/recall";
import { getApp } from "@/lib/shared/apps";
import type { RefKind } from "@/lib/links/tokens";
import { formatRelativeTime, cn } from "@/lib/shared/utils";
import { localDateKey } from "@/lib/tracker/day-keys";

const NO_MONTHS: readonly number[] = Array<number>(RECALL_MONTHS).fill(0);

type TimelineRow = { id: string; thingId: string; subjectKind: RefKind; at: string; action: string; title: string; place: string; note: string };

/** Render text that may carry search-highlight markers. */
function HL({ text, className }: { text: string; className?: string }) {
  return (
    <span className={className}>
      {toHighlightSegments(text).map((seg, i) =>
        seg.hit ? (
          <mark key={i} className="rounded-[3px] bg-app/15 px-0.5 text-app">
            {seg.text}
          </mark>
        ) : (
          <span key={i}>{seg.text}</span>
        ),
      )}
    </span>
  );
}

const eventsApp = getApp("events");
type Tab = "all" | "upcoming" | "overdue" | "timeline";
const TABS: Array<{ value: Tab; label: string }> = [
  { value: "all", label: "All" },
  { value: "upcoming", label: "Upcoming" },
  { value: "overdue", label: "Overdue" },
  { value: "timeline", label: "Timeline" },
];
const HEADING: Record<Exclude<Tab, "timeline">, string> = { all: "All events", upcoming: "Upcoming", overdue: "Overdue" };
const EMPTY: Record<Exclude<Tab, "timeline">, string> = { all: "No events with these tags.", upcoming: "Nothing is scheduled.", overdue: "Nothing is overdue." };
const PAGE_SIZE = 24;

/** Where a scheduled event goes in Upcoming, soonest first. */
function whenDue(next: Date | null, now: Date): string {
  if (!next) return "Paused";
  const days = differenceInCalendarDays(next, now);
  return days < 0 ? "Late" : days === 0 ? "Today" : days <= 7 ? "Next 7 days" : days <= 30 ? "Next 30 days" : "Later";
}

/** "Today", "Sat, 19 December", and the year once it is not this one. */
function dayLabel(dayKey: string): string {
  const day = parseISO(dayKey);
  if (isToday(day)) return "Today";
  if (isYesterday(day)) return "Yesterday";
  return format(day, isThisYear(day) ? "EEE, d MMMM" : "EEE, d MMMM yyyy");
}

export default function EventsPage() {
  const { events, isLoading } = useEvents();
  const aggregates = useThingAggregates();
  const openTasks = useOpenEventTasks(events);
  const months = useThingMonths();
  useEventMaterializer();

  const [tab, setTab] = useState<Tab>("all");
  const [filterTagIds, setFilterTagIds] = useState<string[]>([]);
  const [timelineQuery, setTimelineQuery] = useState("");
  const searchReady = useSearchIndexReady();

  // Occurrence rows feed only the timeline tab's browse/fallback list; the browse
  // cards derive everything from the SQL aggregate, so don't load 500 rows here.
  const { occurrences } = useOccurrences({ limit: 500, enabled: tab === "timeline" });

  const [adding, setAdding] = useState(false);
  const addEvent = () => setAdding(true);
  useNewItemParam(addEvent, !isLoading);

  // Distinct places from SQL (+ each event's default place) — no occurrence rows in JS.
  const occPlaces = usePlaceSuggestions();
  const placeSuggestions = useMemo(() => {
    const set = new Set<string>(occPlaces);
    for (const e of events) if (e.defaultPlace) set.add(e.defaultPlace);
    return [...set].sort();
  }, [occPlaces, events]);

  // Cards = standalone events + every other entity you've logged against
  // (notes/bookmarks/tasks/quotes), overdue-first, plus the tab filter.
  const now = new Date();
  const cards = useMemo(() => {
    // An event's effective subject is itself, or an external entity it tracks
    // (the About… picker). Stats + occurrences live under that id.
    const eventSubjectIds = new Set(events.map((e) => e.subjectId ?? e.id));

    const eventRows = events.map((e) => {
      const agg = aggregates.get(e.subjectId ?? e.id);
      const { stats, next, due } = eventStanding(e, agg, openTasks.get(e.id), now);
      // A one-off is over once its task is done.
      const scheduled = next !== null || (e.schedule !== null && e.schedule.freq !== "once");
      return { type: "event" as const, key: e.id, event: e, agg, scheduled, next, overdue: due?.tone === "late", lastMs: stats.lastAt ? Date.parse(stats.lastAt) : 0 };
    });

    // Non-event subjects that carry occurrences come straight from the SQL
    // aggregate (id + kind + stats), excluding any an event already represents.
    const subjectRows = [...aggregates.entries()]
      .filter(([id]) => !eventSubjectIds.has(id))
      .map(([id, agg]) => {
        const { stats, due } = eventStanding(null, agg, null, now);
        return { type: "subject" as const, key: id, subjectId: id, subjectKind: agg.kind, agg, scheduled: false, next: null, overdue: due?.tone === "late", lastMs: stats.lastAt ? Date.parse(stats.lastAt) : 0 };
      });

    const all = [...eventRows, ...subjectRows].filter((c) => {
      if (tab === "upcoming") return c.scheduled;
      if (tab === "overdue") return c.overdue;
      return true;
    });
    if (tab === "upcoming") return all.sort((a, b) => (a.next?.getTime() ?? Infinity) - (b.next?.getTime() ?? Infinity) || b.lastMs - a.lastMs);
    all.sort((a, b) => Number(b.overdue) - Number(a.overdue) || b.lastMs - a.lastMs);
    return all;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, aggregates, openTasks, tab]);

  // The cards are a JS-computed, overdue-first union (no SQL sort key), so window
  // the render instead of the query: grow on scroll, reset when the tab changes.
  const [loadedCount, setLoadedCount] = useState(PAGE_SIZE);
  const cardFilterKey = `${tab}|${filterTagIds.join()}`;
  const [prevCardFilterKey, setPrevCardFilterKey] = useState(cardFilterKey);
  if (prevCardFilterKey !== cardFilterKey) {
    setPrevCardFilterKey(cardFilterKey);
    setLoadedCount(PAGE_SIZE);
  }

  // Tag membership for every card, not just the visible window: the filter runs
  // before the window, so an event off-screen still has to be judged.
  const cardEntityIds = useMemo(
    () => cards.map((c) => (c.type === "event" ? c.event.id : c.subjectId)),
    [cards],
  );
  const cardTags = useEntityTags(cardEntityIds);

  // Every selected tag has to be present (AND), matching the tasks list.
  const filteredCards = useMemo(() => {
    if (filterTagIds.length === 0) return cards;
    return cards.filter((c) => {
      const ids = cardTags.get(c.type === "event" ? c.event.id : c.subjectId) ?? [];
      return filterTagIds.every((tagId) => ids.includes(tagId));
    });
  }, [cards, cardTags, filterTagIds]);

  const visibleCards = useMemo(() => filteredCards.slice(0, loadedCount), [filteredCards, loadedCount]);
  // Upcoming is in groups by when each is due. The rest is one list, headed even when it is empty.
  const groups = useMemo(() => {
    if (tab === "timeline") return [];
    if (tab !== "upcoming") return [{ label: HEADING[tab], count: filteredCards.length, cards: visibleCards }];
    const labels = filteredCards.map((c) => whenDue(c.next, now));
    return [...new Set(labels)].map((label) => ({
      label,
      count: labels.filter((other) => other === label).length,
      cards: visibleCards.filter((_, i) => labels[i] === label),
    })).filter(({ cards }) => cards.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, filteredCards, visibleCards]);
  const hasMoreCards = visibleCards.length < filteredCards.length;

  // Subject labels: only the visible cards on browse; all subjects (for name
  // search) on the timeline tab — so browse never resolves every subject's label.
  const timelineSubjects = useAllOccurrenceSubjects(tab === "timeline");
  const visibleSubjectRefs = useMemo(
    () => visibleCards.flatMap((c) => (c.type === "subject" ? [{ id: c.subjectId, kind: c.subjectKind }] : [])),
    [visibleCards],
  );
  const subjectLabels = useSubjectLabels(tab === "timeline" ? timelineSubjects : visibleSubjectRefs);

  // Browse / fallback rows from the loaded recency window (in-JS substring match).
  /** What each loaded entry came to, in its event's unit. */
  const amounts = useMemo(() => {
    const units = new Map(events.filter((e) => e.unit).map((e) => [e.subjectId ?? e.id, e.unit]));
    return new Map(occurrences.flatMap((o) => (o.amount !== null && units.has(o.thingId) ? [[o.id, formatAmount(o.amount, units.get(o.thingId)!)] as const] : [])));
  }, [events, occurrences]);

  const fallbackRows = useMemo<TimelineRow[]>(() => {
    const q = timelineQuery.trim().toLowerCase();
    return occurrences
      .map((o) => ({
        id: o.id,
        thingId: o.thingId,
        subjectKind: o.subjectKind,
        at: o.at,
        action: o.action,
        title: subjectLabels.get(o.thingId) ?? "Untitled",
        place: o.place,
        note: o.note,
      }))
      .filter((r) => (q ? `${r.action} ${r.title} ${r.place} ${r.note}`.toLowerCase().includes(q) : true));
  }, [occurrences, subjectLabels, timelineQuery]);

  // Full-history FTS search (when the index is ready) — covers everything, not
  // just the loaded window, and highlights matches.
  const [ftsRows, setFtsRows] = useState<TimelineRow[] | null>(null);
  useEffect(() => {
    const q = timelineQuery.trim();
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (!q || !searchReady) {
        if (!cancelled) setFtsRows(null);
        return;
      }
      const lower = q.toLowerCase();
      const titleThingIds = timelineSubjects
        .filter((s) => (subjectLabels.get(s.id) ?? "").toLowerCase().includes(lower))
        .map((s) => s.id);
      const hits = await searchOccurrences(q, { titleThingIds, limit: 300 });
      if (cancelled) return;
      setFtsRows(
        hits.map((h) => ({
          id: h.occId,
          thingId: h.thingId,
          subjectKind: h.thingKind,
          at: h.at,
          action: h.action,
          title: markLike(subjectLabels.get(h.thingId) ?? "Untitled", q),
          place: h.place,
          note: h.note,
        })),
      );
    }, 140);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [timelineQuery, searchReady, timelineSubjects, subjectLabels]);

  const timeline = useMemo(() => {
    const useFts = searchReady && timelineQuery.trim().length > 0 && ftsRows !== null;
    const rows = useFts ? ftsRows! : fallbackRows;
    const groups = new Map<string, TimelineRow[]>();
    for (const r of rows) {
      // Keyed by the day itself, so the heading can link to it.
      const key = r.at ? localDateKey(new Date(r.at)) : "";
      const arr = groups.get(key) ?? [];
      arr.push(r);
      groups.set(key, arr);
    }
    return [...groups.entries()];
  }, [searchReady, timelineQuery, ftsRows, fallbackRows]);

  if (isLoading) return <EventsLoadingSkeleton />;

  // Something logged on a note or a bookmark is on this page too, so it is only
  // empty when neither exists.
  const isEmpty = events.length === 0 && aggregates.size === 0;

  return (
    <>
      <AppHeader app={eventsApp} mainAction={{ label: "New event", onClick: addEvent }}>
        {isEmpty ? null : (
          <div className="flex items-center gap-2">
            {/* One segmented control: thing filters + the timeline view. */}
            <div role="group" aria-label="Show" className="flex h-12 min-w-0 items-center rounded-full border border-border bg-popover p-1 max-sm:flex-1 sm:h-11">
              {TABS.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  aria-pressed={tab === t.value}
                  onClick={() => setTab(t.value)}
                  className={cn(
                    // The pill is the control's inner height; the hit area is the whole control's.
                    "relative h-full rounded-full px-2.5 font-heading text-[15px] leading-none font-semibold outline-none transition-colors after:absolute after:inset-x-0 after:-inset-y-1 focus-visible:ring-2 focus-visible:ring-ring max-sm:flex-auto sm:px-4",
                    tab !== t.value
                      ? "text-muted-foreground hover:text-foreground"
                      : t.value === "overdue"
                        ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
                        : "bg-app text-on-app",
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Hidden on the timeline, which lists occurrences rather than cards. A
                phone has no room for the tag's name, so there its colour stands in. */}
            {tab !== "timeline" ? (
              <TagFilterButton
                selectedTagIds={filterTagIds}
                onChange={setFilterTagIds}
                summary="tag"
                tagColor
                className="ml-auto max-sm:size-11 max-sm:px-0 max-sm:[&>span]:hidden"
              />
            ) : null}
          </div>
        )}
      </AppHeader>

      <div className="skeleton-settle-in mx-auto max-w-7xl px-[var(--app-gutter-x)] pt-5 pb-[calc(var(--mobile-bottom-fab-clearance)+1rem)] sm:pt-7 sm:pb-16">
        {isEmpty ? (
          <EmptyState
            className="min-h-72"
            action={
              <>
                <p className="max-w-sm bg-background px-3 py-1 text-sm text-muted-foreground">
                  Track recurring things: when they happened, how often, and what&apos;s due. Log one any time, and add a
                  schedule when you want a reminder.
                </p>
                <Button size="lg" onClick={addEvent}>
                  <Plus />
                  New event
                </Button>
              </>
            }
          >
            No events yet.
          </EmptyState>
        ) : tab !== "timeline" ? (
          <>
            {filteredCards.length === 0 ? (
              <EmptyState
                action={
                  filterTagIds.length > 0 ? (
                    <Button variant="outline" onClick={() => setFilterTagIds([])}>
                      Clear tag filter
                    </Button>
                  ) : undefined
                }
              >
                {filterTagIds.length > 0 ? EMPTY.all : EMPTY[tab]}
              </EmptyState>
            ) : null}

            {/* content-visibility keeps off-screen cards from costing layout/paint. */}
            <div key={tab} className="animate-fade-slide-in">
            {groups.map(({ label, count, cards }) => (
            <section key={label} className="not-first:mt-5 sm:not-first:mt-4">
              <CollectionHeading label={label} count={count} late={label === "Late"} className="mb-3 sm:mb-4" />
              <div className={cn("relative gap-x-[18px] md:-mb-[18px]", PACKED_COLUMNS, PACKED_ROWS)}>
              <LeavingItems>
              {cards.map((c, at) => (
                <LeavingItem key={c.key} packAt={at} className="mb-3 [content-visibility:auto] [contain-intrinsic-size:auto_160px] sm:mb-[18px]">
                  {c.type === "event" ? (
                    <EventCard event={c.event} aggregate={c.agg} openTask={openTasks.get(c.event.id)} months={months.get(c.event.subjectId ?? c.event.id) ?? NO_MONTHS} placeSuggestions={placeSuggestions} tagIds={cardTags.get(c.event.id) ?? []} />
                  ) : (
                    <SubjectCard subjectId={c.subjectId} subjectKind={c.subjectKind} label={subjectLabels.get(c.subjectId) ?? ""} aggregate={c.agg} months={months.get(c.subjectId) ?? NO_MONTHS} placeSuggestions={placeSuggestions} />
                  )}
                </LeavingItem>
              ))}
              </LeavingItems>
              </div>
            </section>
            ))}
            </div>

            {hasMoreCards ? (
              <LoadMoreSentinel loaded={visibleCards.length} busy={false} onLoadMore={() => setLoadedCount((n) => n + PAGE_SIZE)} />
            ) : null}
          </>
        ) : (
          <div className="mx-auto max-w-2xl animate-fade-slide-in">
            <div className="relative mb-6">
              <Search className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                value={timelineQuery}
                onChange={(e) => setTimelineQuery(e.target.value)}
                placeholder="Filter by name, place, or note"
                aria-label="Filter the timeline"
                className="pl-11 max-sm:pl-11"
              />
            </div>
            {timeline.length === 0 ? (
              <EmptyState>{timelineQuery.trim() ? "Nothing matches that." : "Nothing logged yet."}</EmptyState>
            ) : (
              <ol>
                {timeline.map(([dayKey, rows]) => (
                  // The rail runs on past each day to meet the next one's dot.
                  <li key={dayKey || "undated"} className="relative pb-6 pl-[26px] last:pb-0">
                    <span aria-hidden className="absolute top-1.5 -bottom-1.5 left-[5px] w-0.5 bg-app-tint" />
                    <span aria-hidden className="absolute top-1 left-0 size-3 rounded-full bg-app" />
                    <h3 className="font-serif text-[15px] leading-tight font-semibold text-muted-foreground">
                      {dayKey ? (
                        <Link href={`/day/${dayKey}`} className="relative transition-colors after:absolute after:inset-x-0 after:-inset-y-3 hover:text-foreground">
                          {dayLabel(dayKey)}
                        </Link>
                      ) : (
                        "No date"
                      )}
                    </h3>
                    <ul>
                      {rows.map((o) => {
                        const app = getApp(`${o.subjectKind}s`);
                        return (
                          <li key={o.id} className="mt-2.5 text-base">
                            <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
                              {o.action ? <HL text={o.action} className="font-semibold text-foreground" /> : null}
                              <button
                                type="button"
                                data-app={app.id}
                                onClick={() => dispatchOpenEntity(o.subjectKind, o.thingId)}
                                className="relative inline-flex max-w-full min-w-0 items-center gap-1.5 text-left text-app after:absolute after:inset-x-0 after:-inset-y-2 hover:underline hover:underline-offset-4"
                              >
                                <app.icon className="size-3.5 shrink-0" aria-hidden />
                                <HL text={o.title} className="min-w-0 truncate" />
                              </button>
                              {amounts.has(o.id) ? <span className="font-semibold tabular-nums">{amounts.get(o.id)}</span> : null}
                              {o.at ? <span className="text-[13px] text-muted-foreground">{formatRelativeTime(new Date(o.at))}</span> : null}
                              {o.place ? (
                                <span className="inline-flex items-center gap-0.5 text-[13px] text-muted-foreground">
                                  <MapPin className="size-3.5" aria-hidden />
                                  <HL text={o.place} />
                                </span>
                              ) : null}
                            </div>
                            {o.note ? <HL text={o.note} className="block font-serif text-[15px] text-muted-foreground italic" /> : null}
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>

      <NewEventDialog open={adding} onOpenChange={setAdding} placeSuggestions={placeSuggestions} />
    </>
  );
}
