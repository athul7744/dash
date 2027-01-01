"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@powersync/react";

import { useCachedQuery } from "@/hooks/use-cached-query";
import { useCurrentUserId } from "@/hooks/use-current-user-id";
import { useSystemPageBlocks, type SystemPageBlockRow } from "@/hooks/use-system-page-blocks";
import { systemPageId } from "@/lib/notes/system-pages";
import { materializeDueEvents } from "@/lib/events/materialize";
import { buildActionVocabulary, type VocabEntry } from "@/lib/events/actions";
import { parseBookmarkContent } from "@/lib/bookmarks/bookmarks";
import { parseQuoteContent } from "@/lib/quotes/quotes";
import { countByMonth, OCCURRENCE_DAYS_SQL, recallSince } from "@/lib/events/recall";
import { keyDay } from "@/lib/events/schedule";
import { stripRefs, type RefKind } from "@/lib/links/tokens";
import {
  parseEventContent,
  parseOccurrenceContent,
  EVENT_BLOCK_TYPE,
  EVENTS_KEY,
  OCCURRENCE_BLOCK_TYPE,
  OCCURRENCE_SUBJECT_SQL,
  type EventItem,
  type Occurrence,
  type ThingLog,
} from "@/lib/events/events";

function toEvent(row: SystemPageBlockRow): EventItem {
  return { id: row.id, sortRank: row.sort_rank ?? "", ...parseEventContent(row.content) };
}

/** Live list of recurring things ("events"), ordered by sort_rank. */
export function useEvents(): { events: EventItem[]; isLoading: boolean } {
  const { items, isLoading } = useSystemPageBlocks("event", EVENTS_KEY, EVENT_BLOCK_TYPE, toEvent);
  return { events: items, isLoading };
}

type EventRow = { id: string; content: string | null; sort_rank: string | null };

/** Live single event by id — for the full-page detail view. `null` when missing. */
export function useEvent(id: string | null | undefined): { event: EventItem | null; isLoading: boolean } {
  const { data = [], isLoading } = useCachedQuery<EventRow>(
    id ? "SELECT id, content, sort_rank FROM blocks WHERE id = ? AND type = ? AND deleted_at IS NULL LIMIT 1" : "SELECT id, content, sort_rank FROM blocks WHERE 1 = 0",
    id ? [id, EVENT_BLOCK_TYPE] : [],
  );
  const event = useMemo(() => (data[0] ? toEvent(data[0]) : null), [data]);
  return { event, isLoading };
}

type OccurrenceRow = { id: string; content: string | null };

/**
 * Live occurrence log, newest first — all of them, one thing's (`thingId`), or a
 * time window (`from`/`to`, half-open, as the Day surface asks for), capped by
 * `limit` for the paginated timeline / per-thing detail.
 */
export function useOccurrences(
  opts: { thingId?: string; limit?: number; enabled?: boolean; from?: string; to?: string } = {},
): { occurrences: Occurrence[]; isLoading: boolean } {
  const userId = useCurrentUserId();
  const { thingId, limit, enabled = true, from, to } = opts;
  const pageId = enabled && userId ? systemPageId(userId, "event", EVENTS_KEY) : null;

  const where = ["page_id = ?", "type = ?", "deleted_at IS NULL"];
  const args: (string | number)[] = [pageId ?? "", OCCURRENCE_BLOCK_TYPE];
  if (thingId) {
    where.push(`${OCCURRENCE_SUBJECT_SQL} = ?`);
    args.push(thingId);
  }
  if (from && to) {
    // `$.at` is a real instant, so these bounds are local-day ones.
    where.push(`json_extract(content, '$.at') >= ?`, `json_extract(content, '$.at') < ?`);
    args.push(from, to);
  }
  const sql = pageId
    ? `SELECT id, content FROM blocks WHERE ${where.join(" AND ")} ORDER BY json_extract(content, '$.at') DESC${limit ? ` LIMIT ${Math.max(1, Math.floor(limit))}` : ""}`
    : "SELECT id, content FROM blocks WHERE 1 = 0";
  const { data = [], isLoading, isFetching } = useCachedQuery<OccurrenceRow>(sql, pageId ? args : [], { reportFetching: true });

  // Settle latch (mirrors useSystemPageBlocks): while the user id resolves,
  // `pageId` is null and the query is the empty `WHERE 1 = 0` stub; and when it
  // swaps to the real query, useQuery briefly reports the old empty result with
  // isLoading=false before re-running. Both would read as "loaded, nothing here"
  // and flash a "not found" on the subject-detail page. Stay loading until the
  // real query has genuinely settled (not fetching); once settled, never flip
  // back so live updates don't blank the view.
  const [settled, setSettled] = useState(false);
  if (!settled && pageId !== null && !isLoading && !isFetching) setSettled(true);

  const occurrences = useMemo<Occurrence[]>(
    () =>
      data.map((r) => {
        const c = parseOccurrenceContent(r.content);
        return { id: r.id, thingId: c.subjectId, ...c };
      }),
    [data],
  );
  return { occurrences, isLoading: !settled };
}

const OCCURRENCE_KINDS = new Set<string>(["note", "task", "bookmark", "quote", "event"]);

/**
 * Every distinct subject that has occurrences, with its kind — the full set (not
 * a recency window), so timeline search can resolve labels across all history.
 */
export function useAllOccurrenceSubjects(enabled = true): { id: string; kind: RefKind }[] {
  const userId = useCurrentUserId();
  const pageId = enabled && userId ? systemPageId(userId, "event", EVENTS_KEY) : null;
  const { data = [] } = useQuery<{ id: string | null; kind: string | null }>(
    pageId
      ? `SELECT DISTINCT ${OCCURRENCE_SUBJECT_SQL} AS id, json_extract(content, '$.subjectKind') AS kind
         FROM blocks WHERE page_id = ? AND type = ? AND deleted_at IS NULL`
      : "SELECT NULL AS id, NULL AS kind WHERE 1 = 0",
    pageId ? [pageId, OCCURRENCE_BLOCK_TYPE] : [],
  );
  return useMemo(
    () =>
      data
        .filter((r): r is { id: string; kind: string | null } => !!r.id)
        .map((r) => ({ id: r.id, kind: (OCCURRENCE_KINDS.has(r.kind ?? "") ? r.kind : "event") as RefKind })),
    [data],
  );
}

export type ThingAggregate = ThingLog & { kind: RefKind };

/**
 * Per-thing occurrence aggregate (count / first / last / subject kind), done
 * entirely in SQLite so the card list never materializes the occurrence rows in
 * JS. Keyed by thing id — one scan that also yields every subject and its kind,
 * so the browse view needs no separate distinct-subject query.
 */
export function useThingAggregates(): Map<string, ThingAggregate> {
  const userId = useCurrentUserId();
  const pageId = userId ? systemPageId(userId, "event", EVENTS_KEY) : null;
  const { data = [] } = useCachedQuery<{ thing: string; n: number; days: number; first: string | null; last: string | null; kind: string | null }>(
    pageId
      ? `SELECT ${OCCURRENCE_SUBJECT_SQL} AS thing, COUNT(*) AS n, ${OCCURRENCE_DAYS_SQL} AS days, MIN(json_extract(content, '$.at')) AS first, MAX(json_extract(content, '$.at')) AS last, MAX(json_extract(content, '$.subjectKind')) AS kind
         FROM blocks WHERE page_id = ? AND type = ? AND deleted_at IS NULL GROUP BY ${OCCURRENCE_SUBJECT_SQL}`
      : "SELECT NULL AS thing, 0 AS n, 0 AS days, NULL AS first, NULL AS last, NULL AS kind WHERE 1 = 0",
    pageId ? [pageId, OCCURRENCE_BLOCK_TYPE] : [],
  );
  return useMemo(() => {
    const map = new Map<string, ThingAggregate>();
    for (const r of data)
      if (r.thing)
        map.set(r.thing, {
          count: r.n,
          days: r.days,
          firstAt: r.first,
          lastAt: r.last,
          kind: (OCCURRENCE_KINDS.has(r.kind ?? "") ? r.kind : "event") as RefKind,
        });
    return map;
  }, [data]);
}

/** The date of each event's task that is still to do, by event id. An event whose last task is done or gone has none. */
export function useOpenEventTasks(events: readonly EventItem[]): Map<string, Date> {
  const ids = useMemo(() => events.flatMap((event) => event.lastTaskId ?? []), [events]);
  const { data } = useCachedQuery<{ id: string; due_date: string | null }>(`SELECT id, due_date FROM tasks WHERE state = 'pending' AND id IN (${inClause(ids)})`, ids);
  return useMemo(() => {
    const dates = new Map(data.map((task) => [task.id, task.due_date]));
    return new Map(
      events.flatMap(({ id, lastTaskId, lastMaterializedKey: key }) => {
        if (!lastTaskId || !dates.has(lastTaskId)) return [];
        const due = dates.get(lastTaskId);
        return [[id, due ? new Date(due) : key && !key.startsWith("manual:") ? keyDay(key) : new Date()] as const];
      }),
    );
  }, [data, events]);
}

/** What a subject's entries add up to: in the last twelve months, in all, and for each entry that has an amount. */
export function useAmounts(subjectId: string): { entries: number; year: number; total: number } {
  const now = new Date();
  const since = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate()).toISOString();
  const amount = "json_extract(content, '$.amount')";
  const { data } = useCachedQuery<{ entries: number; year: number | null; total: number | null }>(
    `SELECT COUNT(${amount}) AS entries, SUM(${amount}) AS total, SUM(CASE WHEN json_extract(content, '$.at') >= ? THEN ${amount} END) AS year
     FROM blocks WHERE type = ? AND deleted_at IS NULL AND ${OCCURRENCE_SUBJECT_SQL} = ?`,
    [since, OCCURRENCE_BLOCK_TYPE, subjectId],
  );
  return { entries: data[0]?.entries ?? 0, year: data[0]?.year ?? 0, total: data[0]?.total ?? 0 };
}

/**
 * Per-thing counts for each of the last twelve months, oldest first — the bars on
 * a card. Only a year of dates leaves SQLite; the months are cut in JS, which
 * knows what the local time was on each of them.
 */
export function useThingMonths(): Map<string, number[]> {
  const userId = useCurrentUserId();
  const pageId = userId ? systemPageId(userId, "event", EVENTS_KEY) : null;
  const since = recallSince(new Date());
  const { data = [] } = useCachedQuery<{ thing: string | null; at: string | null }>(
    pageId
      ? `SELECT ${OCCURRENCE_SUBJECT_SQL} AS thing, json_extract(content, '$.at') AS at
         FROM blocks WHERE page_id = ? AND type = ? AND deleted_at IS NULL AND json_extract(content, '$.at') >= ?`
      : "SELECT NULL AS thing, NULL AS at WHERE 1 = 0",
    pageId ? [pageId, OCCURRENCE_BLOCK_TYPE, since] : [],
  );
  return useMemo(() => countByMonth(data, new Date()), [data]);
}

/** Distinct occurrence places (non-empty), for the log form's place typeahead —
 * a small SQL result, not the whole occurrence log parsed in JS. */
export function usePlaceSuggestions(): string[] {
  const userId = useCurrentUserId();
  const pageId = userId ? systemPageId(userId, "event", EVENTS_KEY) : null;
  const { data = [] } = useQuery<{ place: string | null }>(
    pageId
      ? `SELECT DISTINCT json_extract(content, '$.place') AS place
         FROM blocks WHERE page_id = ? AND type = ? AND deleted_at IS NULL
           AND json_extract(content, '$.place') IS NOT NULL AND json_extract(content, '$.place') <> ''`
      : "SELECT NULL AS place WHERE 1 = 0",
    pageId ? [pageId, OCCURRENCE_BLOCK_TYPE] : [],
  );
  return useMemo(() => data.map((r) => r.place).filter((x): x is string => !!x), [data]);
}

/**
 * Live "action" vocabulary across every occurrence — distinct `$.action` values
 * with counts, collapsed by case-key into canonical entries (`buildActionVocabulary`).
 * Feeds the ActionInput typeahead/dedup/fuzzy. GROUP BY the extracted expression
 * (SQLite can't reference a SELECT alias in WHERE); NULL/'' (old rows) drop out.
 */
export function useActionVocabulary(): VocabEntry[] {
  const userId = useCurrentUserId();
  const pageId = userId ? systemPageId(userId, "event", EVENTS_KEY) : null;
  const { data = [] } = useQuery<{ action: string | null; n: number }>(
    pageId
      ? `SELECT json_extract(content, '$.action') AS action, COUNT(*) AS n
         FROM blocks
         WHERE page_id = ? AND type = ? AND deleted_at IS NULL
           AND json_extract(content, '$.action') IS NOT NULL
           AND json_extract(content, '$.action') <> ''
         GROUP BY json_extract(content, '$.action')`
      : "SELECT NULL AS action, 0 AS n WHERE 1 = 0",
    pageId ? [pageId, OCCURRENCE_BLOCK_TYPE] : [],
  );
  return useMemo(() => buildActionVocabulary(data.map((r) => ({ action: r.action ?? "", count: r.n }))), [data]);
}

const inClause = (ids: string[]) => ids.map(() => "?").join(",");

/**
 * Resolve occurrence subjects to display labels, keyed by subject id. Since each
 * occurrence carries its `subjectKind`, we resolve per-kind (pages by id for
 * notes, tasks by id, blocks by id for event/bookmark/quote) — the note subject
 * is a *page* id, so the edge-anchored `resolve.ts` join doesn't apply. Pass a
 * memoized `subjects` list. Missing ids simply don't appear (caller falls back).
 */
export function useSubjectLabels(subjects: { id: string; kind: RefKind }[]): Map<string, string> {
  const { noteIds, taskIds, blockEntries } = useMemo(() => {
    const notes = new Set<string>();
    const tasks = new Set<string>();
    const blocks = new Map<string, RefKind>();
    for (const s of subjects) {
      if (!s.id) continue;
      if (s.kind === "note") notes.add(s.id);
      else if (s.kind === "task") tasks.add(s.id);
      else blocks.set(s.id, s.kind); // event | bookmark | quote
    }
    return { noteIds: [...notes], taskIds: [...tasks], blockEntries: [...blocks.entries()] };
  }, [subjects]);
  const blockIds = useMemo(() => blockEntries.map(([id]) => id), [blockEntries]);

  const { data: notes = [] } = useCachedQuery<{ id: string; title: string | null }>(
    noteIds.length ? `SELECT id, title FROM pages WHERE id IN (${inClause(noteIds)})` : "SELECT NULL AS id, NULL AS title WHERE 1 = 0",
    noteIds,
  );
  const { data: tasks = [] } = useCachedQuery<{ id: string; title: string | null }>(
    taskIds.length ? `SELECT id, title FROM tasks WHERE id IN (${inClause(taskIds)})` : "SELECT NULL AS id, NULL AS title WHERE 1 = 0",
    taskIds,
  );
  const { data: blocks = [] } = useCachedQuery<{ id: string; content: string | null }>(
    blockIds.length ? `SELECT id, content FROM blocks WHERE id IN (${inClause(blockIds)})` : "SELECT NULL AS id, NULL AS content WHERE 1 = 0",
    blockIds,
  );

  return useMemo(() => {
    const map = new Map<string, string>();
    for (const n of notes) if (n.id) map.set(n.id, (n.title ?? "").trim() || "Untitled note");
    for (const t of tasks) if (t.id) map.set(t.id, stripRefs(t.title ?? "") || "Untitled task");
    const kindById = new Map(blockEntries);
    for (const b of blocks) {
      if (!b.id) continue;
      const kind = kindById.get(b.id);
      if (kind === "bookmark") {
        const x = parseBookmarkContent(b.content);
        map.set(b.id, x.title || x.url || "Untitled bookmark");
      } else if (kind === "quote") {
        const x = parseQuoteContent(b.content);
        map.set(b.id, stripRefs(x.text ?? "") || "Untitled quote");
      } else {
        const x = parseEventContent(b.content);
        map.set(b.id, stripRefs(x.title ?? "") || "Untitled event");
      }
    }
    return map;
  }, [notes, tasks, blocks, blockEntries]);
}

/**
 * Fire the events reconciler once on mount (fire-and-forget, idempotent) — safe
 * on both the dashboard and /events, and under StrictMode double-invoke.
 */
export function useEventMaterializer(): void {
  useEffect(() => {
    void materializeDueEvents();
  }, []);
}
