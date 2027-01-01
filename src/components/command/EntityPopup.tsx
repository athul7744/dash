"use client";

import { useEffect, useMemo, useRef } from "react";
import { usePathname } from "next/navigation";
import { useQuery } from "@powersync/react";

import { TaskCard } from "@/components/tasks/TaskCard";
import { BookmarkCard } from "@/components/bookmarks/BookmarkCard";
import { QuoteCard } from "@/components/quotes/QuoteCard";
import { EventCard } from "@/components/events/EventCard";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useEntityTags } from "@/hooks/use-entity-tags";
import { useOpenEventTasks, type ThingAggregate } from "@/hooks/use-events";
import { useArticleWords } from "@/hooks/use-article";
import { parseBookmarkContent, type Bookmark } from "@/lib/bookmarks/bookmarks";
import { parseQuoteContent, type Quote } from "@/lib/quotes/quotes";
import { OCCURRENCE_DAYS_SQL } from "@/lib/events/recall";
import { parseEventContent, OCCURRENCE_BLOCK_TYPE, OCCURRENCE_SUBJECT_SQL, type EventItem } from "@/lib/events/events";
import type { Task } from "@/lib/powersync/AppSchema";

/** Any single item the palette (or a dashboard nudge) can open in a popup. */
export type EntityRef = { kind: "task" | "bookmark" | "quote" | "event"; id: string };

type TaskRow = Task & { id: string };
type BlockRow = { id: string; content: string | null; sort_rank: string | null };

const EMPTY_TASK = "SELECT * FROM tasks WHERE 1 = 0";
const EMPTY_BLOCK = "SELECT id, content, sort_rank FROM blocks WHERE 1 = 0";

const TITLE: Record<EntityRef["kind"], string> = {
  task: "Task",
  bookmark: "Bookmark",
  quote: "Quote",
  event: "Event",
};

const toBookmark = (r: BlockRow): Bookmark => ({ id: r.id, sortRank: r.sort_rank ?? "", ...parseBookmarkContent(r.content) });
const toQuote = (r: BlockRow): Quote => ({ id: r.id, sortRank: r.sort_rank ?? "", ...parseQuoteContent(r.content) });
const toEvent = (r: BlockRow): EventItem => ({ id: r.id, sortRank: r.sort_rank ?? "", ...parseEventContent(r.content) });

/**
 * Opens one task / bookmark / quote / event over the page, reusing that app's own
 * card (each self-manages its reads/writes via PowerSync). On a phone it is a
 * sheet; on a desktop the card is the surface and the dialog around it is
 * transparent, so it reads like the app's cards.
 *
 * Everything is looked up live by id (local SQLite → instant), so it stays correct
 * regardless of list pagination/virtualization. Used by the command palette and
 * the dashboard hero nudge.
 */
export function EntityPopup({
  item,
  onOpenChange,
}: {
  item: EntityRef | null;
  onOpenChange: (open: boolean) => void;
}) {
  const isTask = item?.kind === "task";
  const isBlock = item != null && item.kind !== "task";

  // The cards carry their own links — an event title opens `/events/<id>`, a
  // reference chip opens its target — and following one should leave the popup
  // behind rather than land you on the new page with the old item still over it.
  // Watching the route covers every such link without each card knowing it is in
  // a dialog; an external link (a bookmark's URL) changes no path, so it stays.
  const pathname = usePathname();
  const pathAtOpen = useRef<string | null>(null);
  useEffect(() => {
    if (!item) {
      pathAtOpen.current = null;
      return;
    }
    if (pathAtOpen.current === null) {
      pathAtOpen.current = pathname;
      return;
    }
    if (pathAtOpen.current !== pathname) onOpenChange(false);
  }, [item, pathname, onOpenChange]);

  // Both lookups exclude trashed rows, the way every list query does — so an
  // entity deleted from the card's own menu stops resolving here too.
  const { data: taskRows = [] } = useQuery<TaskRow>(
    isTask ? "SELECT * FROM tasks WHERE id = ? AND state != 'trashed'" : EMPTY_TASK,
    isTask ? [item.id] : [],
  );
  const { data: subtasks = [] } = useQuery<TaskRow>(
    isTask ? "SELECT * FROM tasks WHERE parent_id = ? ORDER BY created_at ASC" : EMPTY_TASK,
    isTask ? [item.id] : [],
  );
  const { data: blockRows = [] } = useQuery<BlockRow>(
    isBlock ? "SELECT id, content, sort_rank FROM blocks WHERE id = ? AND deleted_at IS NULL" : EMPTY_BLOCK,
    isBlock ? [item.id] : [],
  );

  const taskRow = taskRows[0];
  const blockRow = blockRows[0];
  const ready = isTask ? Boolean(taskRow) : isBlock ? Boolean(blockRow) : false;

  // Deleting from the card's own menu trashes the row, which then stops
  // resolving above — close rather than sit over something that no longer
  // exists. Keyed on the id that last resolved, so neither the first frame of a
  // fresh lookup nor switching straight to another item closes it.
  const resolvedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!item) {
      resolvedFor.current = null;
      return;
    }
    if (ready) {
      resolvedFor.current = item.id;
      return;
    }
    if (resolvedFor.current === item.id) onOpenChange(false);
  }, [item, ready, onOpenChange]);

  // Tags (task/bookmark/event) — the same batched lookup the list pages use; the
  // card seeds its optimistic state from this. Quotes carry no tags.
  const tagsMap = useEntityTags(item ? [item.id] : []);
  const words = useArticleWords(item?.kind === "bookmark" ? [item.id] : []);
  const itemTagIds = item ? tagsMap.get(item.id) ?? [] : [];

  // Event occurrence aggregate (count / first / last), keyed on the effective
  // subject — an event that tracks another thing logs onto that subject's id.
  // Without it the card's stats read 0 / "Never logged".
  const event = useMemo(() => (item?.kind === "event" && blockRow ? toEvent(blockRow) : null), [item?.kind, blockRow]);
  const openTasks = useOpenEventTasks(useMemo(() => (event ? [event] : []), [event]));
  const eventSubjectId = event ? event.subjectId ?? event.id : null;
  const { data: aggRows = [] } = useQuery<{ n: number; days: number; first: string | null; last: string | null }>(
    eventSubjectId
      ? `SELECT COUNT(*) AS n, ${OCCURRENCE_DAYS_SQL} AS days, MIN(json_extract(content, '$.at')) AS first, MAX(json_extract(content, '$.at')) AS last
         FROM blocks WHERE type = ? AND ${OCCURRENCE_SUBJECT_SQL} = ?`
      : "SELECT 0 AS n, 0 AS days, NULL AS first, NULL AS last WHERE 0",
    eventSubjectId ? [OCCURRENCE_BLOCK_TYPE, eventSubjectId] : [],
  );
  const eventAgg: ThingAggregate | undefined = aggRows[0]
    ? { count: aggRows[0].n, days: aggRows[0].days, firstAt: aggRows[0].first, lastAt: aggRows[0].last, kind: "event" }
    : undefined;

  return (
    <Dialog open={item !== null} onOpenChange={onOpenChange}>
      {item && ready ? (
        <DialogContent
          showCloseButton={false}
          overlayClassName="supports-backdrop-filter:backdrop-blur-md"
          className="flex w-full flex-col gap-3.5 sm:max-w-lg sm:items-end sm:gap-3 sm:bg-transparent sm:p-0 sm:ring-0"
        >
          <DialogTitle className="sm:sr-only">{TITLE[item.kind]}</DialogTitle>
          <DialogDescription className="sr-only">View and edit this {item.kind}.</DialogDescription>
          {/* A solid backing, so a card's translucent fill doesn't show the blurred
              page through it. */}
          <div className="w-full rounded-[18px] bg-background">
            {item.kind === "task" ? (
              <TaskCard task={taskRow!} subtasks={subtasks} tagIds={itemTagIds} />
            ) : item.kind === "bookmark" ? (
              <BookmarkCard bookmark={toBookmark(blockRow!)} tagIds={itemTagIds} words={words.get(item.id)} />
            ) : item.kind === "quote" ? (
              <QuoteCard quote={toQuote(blockRow!)} />
            ) : (
              <EventCard event={event!} aggregate={eventAgg} openTask={openTasks.get(event!.id)} tagIds={itemTagIds} />
            )}
          </div>
          <Button variant="secondary" onClick={() => onOpenChange(false)} className="max-sm:h-[52px] max-sm:w-full max-sm:text-base">
            Close
          </Button>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
