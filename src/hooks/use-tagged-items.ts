"use client";

/**
 * Live reads behind the tag pages and the tag picker's counts. The SQL is in
 * `lib/tags/tagged-items.ts`; every list comes back capped, already filtered and
 * already ordered, so no screen loads the vault to show one tag.
 */

import { useMemo } from "react";

import { useCachedQuery } from "@/hooks/use-cached-query";
import { useSettled } from "@/hooks/use-settled";
import { getPageDescription } from "@/components/notes/page/utils";
import { bookmarkHost, parseBookmarkContent } from "@/lib/bookmarks/bookmarks";
import { eventStanding, parseEventContent } from "@/lib/events/events";
import { parseHighlightContent } from "@/lib/highlights/highlights";
import { stripRefs } from "@/lib/links/tokens";
import { parseQuoteContent } from "@/lib/quotes/quotes";
import { formatRelativeTime } from "@/lib/shared/utils";
import {
  coTagsQuery,
  foldTagUsage,
  highlightDetail,
  kindCountsQuery,
  TAGGED_KINDS,
  TAG_USAGE_SQL,
  taggedRowsQuery,
  taskDetail,
  type TaggedKind,
  type TagUsage,
} from "@/lib/tags/tagged-items";

/** How many live items each tag is on. */
export function useTagUsage(): { usage: Map<string, TagUsage>; isLoading: boolean } {
  const { data, isLoading } = useCachedQuery<{ tag_id: string; kind: string; n: number }>(TAG_USAGE_SQL);
  const usage = useMemo(() => foldTagUsage(data), [data]);
  return { usage, isLoading };
}

/** One item on a tag page, reduced to what its row says. */
export interface TaggedItem {
  id: string;
  kind: TaggedKind;
  title: string;
  detail: string;
  done?: boolean;
  late?: boolean;
  /** Where the row goes, for a kind that has a page; the rest open in the shared popup. */
  href?: string;
  /** Every tag it carries, this one included. */
  tagIds: string[];
}

type Row = {
  id: string;
  tag_ids: string | null;
  title: string | null;
  content: string | null;
  due_date: string | null;
  state: string | null;
  completed_at: string | null;
  steps: number;
  steps_done: number;
  properties: string | null;
  updated_at: string | null;
  preview_content: string | null;
  log_count: number | null;
  log_days: number | null;
  open_task: string | null;
  first_at: string | null;
  last_at: string | null;
};

const clean = (text: string | null | undefined, fallback: string) => stripRefs(text ?? "").trim() || fallback;

function toItem(kind: TaggedKind, row: Row, now: Date): TaggedItem {
  const base = { id: row.id, kind, tagIds: row.tag_ids ? row.tag_ids.split(",") : [] };
  switch (kind) {
    case "task": {
      const { text, late } = taskDetail({ ...row, steps: row.steps ?? 0, steps_done: row.steps_done ?? 0 }, now);
      return { ...base, title: clean(row.title, "Untitled task"), detail: text, late, done: row.state === "completed" };
    }
    case "note": {
      const summary = stripRefs(getPageDescription(row.properties, row.preview_content) ?? "").trim();
      const edited = row.updated_at ? `Edited ${formatRelativeTime(new Date(row.updated_at))}` : "Empty";
      return { ...base, title: clean(row.title, "Untitled note"), detail: summary || edited, href: `/notes/${row.id}` };
    }
    case "bookmark": {
      const bookmark = parseBookmarkContent(row.content);
      return { ...base, title: clean(bookmark.title || bookmark.url, "Untitled bookmark"), detail: bookmarkHost(bookmark) };
    }
    case "event": {
      const event = parseEventContent(row.content);
      const aggregate = row.log_count ? { count: row.log_count, days: row.log_days ?? 0, firstAt: row.first_at, lastAt: row.last_at } : undefined;
      const { stats, due } = eventStanding(event, aggregate, row.open_task ? new Date(row.open_task) : null, now);
      const late = due?.tone === "late";
      const log = stats.lastAt
        ? `${formatRelativeTime(new Date(stats.lastAt))}, ${stats.count} ${stats.count === 1 ? "time" : "times"}`
        : "Never logged";
      return { ...base, title: clean(event.title, "Untitled event"), detail: late ? `${log}, ${due.label.toLowerCase()}` : log, late };
    }
    case "highlight": {
      const highlight = parseHighlightContent(row.content);
      // It has no page of its own; the day it marks is where it is read.
      return { ...base, title: clean(highlight.title, "Untitled highlight"), detail: highlightDetail(highlight.at, now), href: highlight.at ? `/day/${highlight.at}` : undefined };
    }
    case "quote": {
      const quote = parseQuoteContent(row.content);
      return { ...base, title: clean(quote.text, "Untitled quote"), detail: quote.author || "Unknown" };
    }
  }
}

/** Rows shown per group before "Show all". */
const GROUP_LIMIT = 8;

export interface TaggedGroup {
  kind: TaggedKind;
  count: number;
  items: TaggedItem[];
}

/**
 * Everything carrying all of `tagIds` (at least one): how many there are of each
 * kind, the tags they also carry, and the rows for `kind`, or for every kind.
 * Groups are capped unless their kind is the one on show or is in `expanded`.
 */
export function useTaggedItems(
  tagIds: readonly string[],
  kind: TaggedKind | null,
  expanded: ReadonlySet<TaggedKind>,
): { groups: TaggedGroup[]; counts: Partial<Record<TaggedKind, number>>; total: number; coTags: { id: string; count: number }[]; isLoading: boolean } {
  const countsQuery = kindCountsQuery(tagIds);
  const coQuery = coTagsQuery(tagIds);
  const { data: countRows, isLoading: countsLoading } = useCachedQuery<{ kind: TaggedKind; n: number }>(countsQuery.sql, countsQuery.params);
  const { data: coRows } = useCachedQuery<{ tag_id: string; n: number }>(coQuery.sql, coQuery.params);

  // Every kind stays queried whichever is on show, so switching between them has
  // the rows already and never passes through an empty page.
  const rows = {} as Record<TaggedKind, Row[]>;
  let rowsLoading = false;
  for (const candidate of TAGGED_KINDS) {
    const query = taggedRowsQuery(candidate, tagIds, kind === candidate || expanded.has(candidate) ? undefined : GROUP_LIMIT);
    // TAGGED_KINDS is a constant, so this is the same number of hooks in the same
    // order on every render.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const { data, isLoading } = useCachedQuery<Row>(query.sql, query.params);
    rows[candidate] = data;
    rowsLoading ||= isLoading;
  }

  const counts: Partial<Record<TaggedKind, number>> = {};
  let total = 0;
  for (const row of countRows) {
    counts[row.kind] = row.n;
    total += row.n;
  }

  const now = new Date();
  const groups = TAGGED_KINDS.filter((candidate) => (kind === null || kind === candidate) && rows[candidate].length > 0).map((candidate) => ({
    kind: candidate,
    count: counts[candidate] ?? rows[candidate].length,
    items: rows[candidate].map((row) => toItem(candidate, row, now)),
  }));

  // Narrowing swaps the queries; what is on screen stays until the new rows land,
  // rather than blinking through a skeleton.
  const settled = useSettled(countsLoading || rowsLoading);
  return { groups, counts, total, coTags: coRows.map((row) => ({ id: row.tag_id, count: row.n })), isLoading: !settled };
}
