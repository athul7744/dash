"use client";

import Link from "next/link";
import { CalendarClock, Ellipsis, ListPlus, Pause, Play, SkipForward, Tag as TagIcon, Trash2 } from "lucide-react";

import { DuePill, YearBars } from "@/components/events/EventFacts";
import { EventLogNow } from "@/components/events/EventLogNow";
import { EntityTile } from "@/components/shell/EntityTile";
import { SelectedTagPills } from "@/components/tags/SelectedTagPills";
import { TagSelector } from "@/components/tags/TagSelector";
import { useToast } from "@/components/toast/ToastProvider";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { type ThingAggregate } from "@/hooks/use-events";
import { useOptimisticTagIds } from "@/hooks/use-entity-tags";
import { canSkip, useSkipEvent } from "@/hooks/use-skip-event";
import { useTrashAction } from "@/hooks/use-trash-action";
import { generateTaskForEvent } from "@/lib/events/materialize";
import { eventStanding, toggleActive, updateEvent, type EventItem } from "@/lib/events/events";
import { describeGap } from "@/lib/events/recall";
import { describeSchedule, formatSchedule } from "@/lib/events/schedule";
import { stripRefs } from "@/lib/links/tokens";
import { cn, formatRelativeTime } from "@/lib/shared/utils";

const CARD_BTN =
  "grid size-11 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:size-8";

/**
 * A compact, read-only summary of one recurring "thing": what it is and when it
 * last happened beside the Log button, a year of it in twelve bars, then its
 * schedule, how many times, whether it is due, and its tags. The whole card links
 * to the full editor (`/events/[id]`); the controls opt back into pointer events
 * so they don't trigger navigation. Stats and bars come from the page's own
 * queries, so there's no per-card scan.
 */
export function EventCard({
  event,
  aggregate,
  openTask,
  months,
  placeSuggestions = [],
  tagIds = [],
}: {
  event: EventItem;
  aggregate?: ThingAggregate;
  /** The date of its task that is still to do (`useOpenEventTasks`). */
  openTask?: Date | null;
  /** Counts for the last twelve months, oldest first. Leave out to draw no bars. */
  months?: readonly number[];
  placeSuggestions?: string[];
  /** Tag ids from entity_tags (batched by the list); membership's source of truth. */
  tagIds?: string[];
}) {
  // Seeded from entity_tags via a stable joined key; setter drives optimistic edits.
  const [selectedTagIds, setSelectedTagIds] = useOptimisticTagIds(tagIds);
  const trash = useTrashAction();
  const { toast } = useToast();
  const s = event.schedule;
  const { stats, next, due } = eventStanding(event, aggregate, openTask, new Date());
  const lastAtDate = stats.lastAt ? new Date(stats.lastAt) : null;
  const skip = useSkipEvent();
  // A schedule already says how often; the usual gap is news only without one.
  const gap = !s && stats.expectedGapDays != null ? describeGap(stats.expectedGapDays) : null;
  const cadence = s ? formatSchedule(s) : gap ? `About every ${gap.n} ${gap.unit}` : "No schedule";
  const titleText = stripRefs(event.title) || "Untitled event";

  const makeTask = async () => {
    if (await generateTaskForEvent(event.id)) toast({ message: "Task added" });
    else toast({ message: "Name the event first, then make a task.", kind: "failed" });
  };

  return (
    <article
      className={cn(
        "relative rounded-[18px] border border-border bg-card py-4 pr-3 pl-4 transition-colors hover:border-foreground/25",
        !event.active && "opacity-70",
      )}
    >
      {/* Full-card link sits beneath the content; interactive controls opt back
          into pointer events so they don't trigger navigation. */}
      <Link
        href={`/events/${event.id}`}
        aria-label={`Open ${titleText}`}
        className="absolute inset-0 z-0 rounded-[18px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />

      <div className="pointer-events-none relative z-10">
        <div className="flex items-center gap-3">
          <EntityTile app="events" icon={CalendarClock} size={38} className="rounded-[11px]" />
          <div className="min-w-0 flex-1">
            <h3 className={cn("line-clamp-2 font-heading text-[19px] leading-tight font-bold break-words", !event.active && "line-through")}>{titleText}</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">{lastAtDate ? `Last ${formatRelativeTime(lastAtDate)}` : "Never logged"}</p>
          </div>
          <span className="pointer-events-auto">
            {/* An event that tracks something else keeps its log there. */}
            <EventLogNow
              variant="tint"
              label={`Log ${titleText}`}
              subjectId={event.subjectId ?? event.id}
              subjectKind={event.subjectKind ?? "event"}
              defaultPlace={event.defaultPlace}
              placeSuggestions={placeSuggestions}
              unit={event.unit}
              inCard
            />
          </span>
        </div>

        {months ? <YearBars months={months} className="mt-3.5 mr-1" /> : null}

        <div className="mt-1.5 flex items-center gap-2 text-sm text-muted-foreground sm:mt-2">
          <span
            className="min-w-0 flex-1"
            title={describeSchedule({ schedule: s, daysBefore: event.daysBefore, active: event.active }, next)}
          >
            {s && !event.active ? "Paused, " : ""}
            {s && !event.active ? cadence.charAt(0).toLowerCase() + cadence.slice(1) : cadence},{" "}
            <span className="whitespace-nowrap">
              {stats.count} {stats.count === 1 ? "time" : "times"}
            </span>
          </span>
          {due ? <DuePill due={due} /> : null}
          <span className="pointer-events-auto -mr-1 flex items-center">
            <TagSelector
              selectedTagIds={selectedTagIds}
              onSelectedTagIdsChange={(ids) => {
                setSelectedTagIds(ids);
                void updateEvent(event.id, { tags: ids });
              }}
              showSelectedTags={false}
              align="end"
              triggerProps={{ "aria-label": "Tags", title: "Tags" }}
              triggerContent={<TagIcon className="size-4" />}
              triggerClassName={CARD_BTN}
            />
            <DropdownMenu>
              <DropdownMenuTrigger aria-label="More actions" className={cn(CARD_BTN, "max-sm:-ml-2")}>
                <Ellipsis className="size-4.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={() => void makeTask()}>
                  <ListPlus />
                  Make a task
                </DropdownMenuItem>
                {canSkip(event) ? (
                  <DropdownMenuItem onClick={() => void skip(event.id)}>
                    <SkipForward />
                    Skip this time
                  </DropdownMenuItem>
                ) : null}
                {s ? (
                  <DropdownMenuItem onClick={() => void toggleActive(event.id)}>
                    {event.active ? <Pause /> : <Play />}
                    {event.active ? "Pause scheduling" : "Resume scheduling"}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem variant="destructive" onClick={() => trash("event", event.id, titleText)}>
                  <Trash2 />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </span>
        </div>

        <SelectedTagPills tagIds={selectedTagIds} className="mt-1.5" />
      </div>
    </article>
  );
}
