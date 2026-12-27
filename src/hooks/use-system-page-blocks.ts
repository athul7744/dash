"use client";

import { useMemo } from "react";
import { useQuery } from "@powersync/react";

import { useCachedQuery } from "@/hooks/use-cached-query";

import { useCurrentUserId } from "@/hooks/use-current-user-id";
import { useSettled } from "@/hooks/use-settled";
import { systemPageId, type SystemPageKind } from "@/lib/notes/system-pages";

/** A raw block row from a system page: `{ id, content, sort_rank }`. */
export type SystemPageBlockRow = { id: string; content: string | null; sort_rank: string | null };

const EMPTY_QUERY = "SELECT id, content, sort_rank FROM blocks WHERE 1 = 0";
const LIST_QUERY =
  "SELECT id, content, sort_rank FROM blocks WHERE page_id = ? AND type = ? AND deleted_at IS NULL ORDER BY sort_rank ASC";

/**
 * Live list of the blocks on a feature-owned system page (bookmarks, quotes,
 * reminders, highlights), ordered by sort_rank and mapped through `parse`. This is the one
 * shape those three app-item hooks share: it resolves the deterministic page id
 * from the current user, runs the block query, and latches "settled" the first
 * time the real query returns a non-fetching result — bridging the brief
 * empty→real query swap so the empty state can't flash before rows arrive (once
 * settled it never flips back, so live updates don't blank).
 *
 * `parse` must be a stable reference (define it at module scope) so the memoized
 * mapping doesn't recompute every render.
 */
export function useSystemPageBlocks<T>(
  kind: SystemPageKind,
  key: string,
  blockType: string,
  parse: (row: SystemPageBlockRow) => T,
): { items: T[]; isLoading: boolean } {
  const userId = useCurrentUserId();
  const pageId = userId ? systemPageId(userId, kind, key) : null;

  const query = pageId ? LIST_QUERY : EMPTY_QUERY;
  const args = pageId ? [pageId, blockType] : [];
  // Cached, so returning to this app paints the rows it last showed instead of
  // assembling the list again; `isLoading` from it means "nothing to show",
  // which is already false when there is something remembered.
  const { data, isLoading } = useCachedQuery<SystemPageBlockRow>(query, args);

  const settled = useSettled(pageId === null || isLoading);

  const items = useMemo(() => data.map(parse), [data, parse]);
  return { items, isLoading: !settled };
}

const COUNT_EMPTY = "SELECT 0 AS c WHERE 0";

/**
 * Paginated variant of {@link useSystemPageBlocks}: loads only a `limit`-sized
 * window (the DB does the paging — the whole list never lands in JS) plus a
 * `total` for the matching rows, so the caller can drive infinite scroll. An
 * optional `where` fragment (with `whereArgs`) filters in SQL — pass it so the
 * filter runs before the LIMIT, not on an already-truncated window.
 */
export function useSystemPageBlocksPaged<T>(
  kind: SystemPageKind,
  key: string,
  blockType: string,
  parse: (row: SystemPageBlockRow) => T,
  opts: { limit: number; where?: string; whereArgs?: (string | number)[]; /** Last added first; otherwise in the order they were added. */ newestFirst?: boolean },
): { items: T[]; total: number; isLoading: boolean } {
  const userId = useCurrentUserId();
  const pageId = userId ? systemPageId(userId, kind, key) : null;
  const filter = opts.where ? ` AND (${opts.where})` : "";
  const whereArgs = opts.whereArgs ?? [];

  const listQuery = pageId
    ? `SELECT id, content, sort_rank FROM blocks WHERE page_id = ? AND type = ? AND deleted_at IS NULL${filter} ORDER BY sort_rank ${opts.newestFirst ? "DESC" : "ASC"} LIMIT ?`
    : EMPTY_QUERY;
  const listArgs = pageId ? [pageId, blockType, ...whereArgs, opts.limit] : [];
  const { data, isLoading } = useCachedQuery<SystemPageBlockRow>(listQuery, listArgs);

  const { data: countRows = [] } = useQuery<{ c: number }>(
    pageId ? `SELECT COUNT(*) AS c FROM blocks WHERE page_id = ? AND type = ? AND deleted_at IS NULL${filter}` : COUNT_EMPTY,
    pageId ? [pageId, blockType, ...whereArgs] : [],
  );

  const settled = useSettled(pageId === null || isLoading);

  const items = useMemo(() => data.map(parse), [data, parse]);
  return { items, total: countRows[0]?.c ?? 0, isLoading: !settled };
}
