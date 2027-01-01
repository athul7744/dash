"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { format, isToday, isYesterday } from "date-fns";
import { Ellipsis, MapPin, Pencil, Trash2 } from "lucide-react";

import { EventEditDialog } from "@/components/events/EventLogNow";
import { FoldingRow, FoldingRows } from "@/components/motion/LeavingItems";
import { EmptyState } from "@/components/shell/EmptyState";
import { useToast } from "@/components/toast/ToastProvider";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useOccurrences } from "@/hooks/use-events";
import { deleteOccurrence, logOccurrence, type Occurrence } from "@/lib/events/events";
import { formatAmount } from "@/lib/events/recall";
import { formatRelativeTime } from "@/lib/shared/utils";
import { localDateKey } from "@/lib/tracker/day-keys";

const SOURCE_LABEL: Record<Exclude<Occurrence["source"], "manual">, { label: string; title: string }> = {
  task: { label: "Task", title: "Logged when a linked task was completed" },
  schedule: { label: "Scheduled", title: "Logged by the schedule" },
};

const ROW_BTN =
  "size-8 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The full occurrence log for one event: newest first, grouped by month, each
 * row editable via the Compose dialog (date / time / place / note) or deletable.
 * This is the recall surface the card never had — every occurrence is addressable.
 */
export function OccurrenceLog({ subjectId, placeSuggestions = [], unit = "" }: { subjectId: string; placeSuggestions?: string[]; unit?: string }) {
  const { occurrences, isLoading } = useOccurrences({ thingId: subjectId, limit: 400 });
  const { toast } = useToast();
  const [editing, setEditing] = useState<string | null>(null);

  const groups = useMemo(() => {
    const map = new Map<string, Occurrence[]>();
    for (const o of occurrences) {
      const key = o.at ? format(new Date(o.at), "MMMM yyyy") : "No date";
      const arr = map.get(key) ?? [];
      arr.push(o);
      map.set(key, arr);
    }
    return [...map.entries()];
  }, [occurrences]);

  const editingOcc = editing ? occurrences.find((o) => o.id === editing) ?? null : null;

  // An entry is one tap from gone on a phone, so it comes back the same way
  // everything else does. The same id, so it is the same entry again.
  const remove = (o: Occurrence) => {
    void deleteOccurrence(o.id);
    toast({
      message: "Entry deleted",
      actionLabel: "Undo",
      onAction: () => void logOccurrence(o.subjectId, { id: o.id, at: o.at || null, action: o.action, place: o.place, note: o.note, amount: o.amount, source: o.source, subjectKind: o.subjectKind }),
    });
  };

  if (isLoading) return null;
  if (occurrences.length === 0) return <EmptyState>Nothing logged yet.</EmptyState>;

  return (
    <div>
      {groups.map(([month, rows]) => (
        <section key={month} className="mb-4 last:mb-0">
          <h3 className="pb-1.5 text-[13px] text-muted-foreground">{month}</h3>
          <FoldingRows>
            {rows.map((o) => (
              <FoldingRow key={o.id} className="">
                <OccurrenceRow occurrence={o} unit={unit} onEdit={() => setEditing(o.id)} onDelete={() => remove(o)} />
              </FoldingRow>
            ))}
          </FoldingRows>
        </section>
      ))}

      <EventEditDialog
        occurrence={editingOcc}
        placeSuggestions={placeSuggestions}
        unit={unit}
        open={editingOcc !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      />
    </div>
  );
}

function OccurrenceRow({ occurrence: o, unit, onEdit, onDelete }: { occurrence: Occurrence; unit: string; onEdit: () => void; onDelete: () => void }) {
  const at = o.at ? new Date(o.at) : null;
  const source = o.source === "manual" ? null : SOURCE_LABEL[o.source];
  return (
    <div className="group flex items-start gap-3 border-t border-border py-1">
      {/* The date opens that whole day — every app's record of it, not just this log. */}
      {at ? (
        <Link
          href={`/day/${localDateKey(at)}`}
          title={`Open ${format(at, "d MMMM yyyy")}`}
          className="flex min-h-11 w-[74px] shrink-0 items-center font-serif text-[15px] text-muted-foreground transition-colors hover:text-app"
        >
          {isToday(at) ? "Today" : isYesterday(at) ? "Yesterday" : format(at, "d MMM")}
        </Link>
      ) : (
        <span className="flex min-h-11 w-[74px] shrink-0 items-center font-serif text-[15px] text-muted-foreground">No date</span>
      )}

      <div className="min-w-0 flex-1 py-[11px] text-[15px] leading-[1.45]">
        <p className="break-words">
          {o.action ? <span className="font-medium">{o.action}</span> : null}
          {o.action && o.note ? ", " : null}
          {o.note ? <span className={o.action ? "text-muted-foreground" : undefined}>{o.note}</span> : null}
          {!o.action && !o.note ? <span className="text-muted-foreground">{at ? format(at, "p") : "Logged"}</span> : null}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-muted-foreground">
          {at ? <span>{formatRelativeTime(at)}</span> : null}
          {o.place ? (
            <span className="inline-flex items-center gap-0.5">
              <MapPin className="size-3.5" aria-hidden />
              {o.place}
            </span>
          ) : null}
          {source ? (
            <span className="rounded-full bg-app-tint px-2 py-0.5 text-xs text-app" title={source.title}>
              {source.label}
            </span>
          ) : null}
        </p>
      </div>

      {unit && o.amount !== null ? <span className="flex h-11 shrink-0 items-center text-[15px] font-semibold tabular-nums">{formatAmount(o.amount, unit)}</span> : null}

      {/* A phone has no hover to reveal these with, so it gets one menu instead. */}
      <div className="flex h-11 shrink-0 items-center opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 max-sm:hidden pointer-coarse:opacity-100">
        <button type="button" aria-label="Edit" title="Edit" onClick={onEdit} className={`grid ${ROW_BTN}`}>
          <Pencil className="size-4" />
        </button>
        <button type="button" aria-label="Delete" title="Delete" onClick={onDelete} className={`grid ${ROW_BTN} hover:bg-destructive/10 hover:text-destructive`}>
          <Trash2 className="size-4" />
        </button>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label="Entry actions" className="-mr-2.5 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden">
          <Ellipsis className="size-[18px]" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuItem onClick={onEdit}>
            <Pencil />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={onDelete}>
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
