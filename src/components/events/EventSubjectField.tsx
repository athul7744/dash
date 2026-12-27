"use client";

import { useMemo, useState } from "react";
import { Link2, X } from "lucide-react";

import { dispatchOpenEntity } from "@/components/links/EntityRefNode";
import { RefField } from "@/components/links/RefField";
import { EntityTile } from "@/components/shell/EntityTile";
import { useSubjectLabels } from "@/hooks/use-events";
import { updateEvent, type EventItem } from "@/lib/events/events";
import { parseRefTokens } from "@/lib/links/tokens";
import { getApp } from "@/lib/shared/apps";

/**
 * "Tracks" — link this event to another entity so its logs land on that
 * entity's timeline instead of the event's own. Lives on the detail surface
 * (not the schedule dialog): it's about where occurrences land, not cadence.
 * The first id-bound `[[ ]]` token becomes the subject; clearing reverts to self.
 */
export function EventSubjectField({ event }: { event: EventItem }) {
  const [draft, setDraft] = useState("");
  const subjects = useMemo(
    () => (event.subjectId && event.subjectKind ? [{ id: event.subjectId, kind: event.subjectKind }] : []),
    [event.subjectId, event.subjectKind],
  );
  const labels = useSubjectLabels(subjects);

  return (
    <div className="flex min-h-14 items-center gap-3 rounded-[18px] border border-border bg-card px-4 text-[15px]">
      <Link2 className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
      <span className="shrink-0 text-muted-foreground">Tracks</span>
      {event.subjectId && event.subjectKind ? (
        <>
          <button
            type="button"
            onClick={() => dispatchOpenEntity(event.subjectKind!, event.subjectId!)}
            className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 text-left outline-none hover:underline hover:underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <EntityTile app={`${event.subjectKind}s`} icon={getApp(`${event.subjectKind}s`).icon} size={26} className="rounded-lg" />
            <span className="min-w-0 truncate font-medium">{labels.get(event.subjectId) ?? "…"}</span>
          </button>
          <button
            type="button"
            aria-label="Clear subject"
            title="Clear"
            onClick={() => void updateEvent(event.id, { subjectKind: null, subjectId: null })}
            className="-mr-3 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring sm:-mr-2 sm:size-8"
          >
            <X className="size-4" />
          </button>
        </>
      ) : (
        <RefField
          value={draft}
          singleLine
          excludeId={event.id}
          ariaLabel="Event subject"
          placeholder="another thing, type [["
          onChange={(v) => {
            const tok = parseRefTokens(v).find((t) => t.kind && t.id);
            if (tok?.kind && tok.id) {
              void updateEvent(event.id, { subjectKind: tok.kind, subjectId: tok.id });
              setDraft("");
            } else {
              setDraft(v);
            }
          }}
          className="min-w-0 flex-1 bg-transparent py-3 outline-none"
        />
      )}
    </div>
  );
}
