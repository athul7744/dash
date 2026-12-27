"use client";

import { useId, useState } from "react";
import { format, isToday, isYesterday, subDays } from "date-fns";
import { Check, ChevronDown, Clock, MapPin, Plus, StickyNote } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ActionInput } from "@/components/events/ActionInput";
import { useMediaQuery } from "@/hooks/use-media-query";
import { logOccurrence, updateOccurrence, type Occurrence } from "@/lib/events/events";
import type { RefKind } from "@/lib/links/tokens";
import { cn } from "@/lib/shared/utils";

/** Stopwatch mark — the app's identity for "log a moment" (distinct from Plus/History). */
function StopwatchIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <circle cx="12" cy="13" r="8" />
      <path d="M9 2h6M12 2v3M12 10v6M9 13h6" />
    </svg>
  );
}

interface LogProps {
  /** Subject the occurrence is logged against — any entity id, not just events. */
  subjectId: string;
  /** Kind of that subject; stored on the occurrence so it renders/filters correctly. */
  subjectKind?: RefKind;
  defaultPlace?: string;
  placeSuggestions?: string[];
  /**
   * Trigger shape:
   *  - "icon" (default) — a round icon button, matching a card's other actions.
   *  - "tint" — a tinted "Log" pill, for the events list where logging is the point.
   *  - "main" — the screen's filled button: large where it floats on a phone,
   *    header-sized on a desktop.
   */
  variant?: "icon" | "tint" | "main";
  /** Accessible name, when the subject is worth naming ("Log Haircut"). */
  label?: string;
  /**
   * Compose opens as a lightweight Popover only when this trigger lives in a
   * card AND the viewport is desktop; otherwise it opens as a Dialog, which is a
   * sheet on a phone.
   */
  inCard?: boolean;
}

const TRIGGER_CLASS: Record<NonNullable<LogProps["variant"]>, string> = {
  icon: "size-8 text-muted-foreground hover:bg-accent hover:text-app max-sm:size-11",
  tint: "h-11 gap-1.5 bg-app-tint px-3.5 font-heading text-[15px] font-bold text-app hover:bg-app/20 sm:h-10",
  main: "h-12 gap-2 bg-app pr-5 pl-4 font-heading text-base font-bold text-on-app shadow-lg hover:bg-app/85 focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:h-10 sm:gap-1.5 sm:pr-4 sm:pl-3 sm:text-[15px] sm:shadow-none sm:max-lg:w-10 sm:max-lg:p-0",
};

/**
 * The single, quiet way to log an occurrence — a small stopwatch trigger that
 * ALWAYS opens Compose (no one-tap, so nothing is logged by accident). Compose
 * leads with "what happened", defaults the moment to now (date **and** time),
 * and keeps place/note optional. On a card on desktop it opens as a Popover
 * anchored to the trigger; everywhere else (mobile, or on a page) as a Dialog.
 */
export function EventLogNow({ subjectId, subjectKind = "event", defaultPlace = "", placeSuggestions = [], variant = "icon", label, inCard = false }: LogProps) {
  const [open, setOpen] = useState(false);
  const [seq, setSeq] = useState(0);
  const isDesktop = useMediaQuery("(min-width: 640px)");
  const asPopover = inCard && isDesktop;

  const name = label ?? (variant === "main" ? "Log now" : "Log an event");
  // Logging is always the Events app's action, so it keeps that accent on a
  // bookmark or a quote.
  const trigger = {
    "aria-label": name,
    title: name,
    "data-app": "events",
    className: cn(
      "inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
      TRIGGER_CLASS[variant],
    ),
    children: (
      <>
        <StopwatchIcon className={cn("shrink-0", variant === "main" ? "size-5 sm:size-[18px]" : "size-4")} />
        {variant === "tint" ? "Log" : variant === "main" ? <span className="sm:max-lg:sr-only">Log now</span> : null}
      </>
    ),
  };

  if (asPopover) {
    return (
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setSeq((n) => n + 1); // fresh Compose state each open
        }}
      >
        <PopoverTrigger {...trigger} />
        <PopoverContent data-app="events" align="end" className="w-80 gap-0 p-4">
          <h2 className="app-dot font-heading text-xl leading-tight font-bold tracking-tight">New entry</h2>
          <ComposeForm
            key={seq}
            submitLabel="Log"
            initial={{ place: defaultPlace }}
            placeSuggestions={placeSuggestions}
            onSubmit={({ action, at, place, note }) =>
              void logOccurrence(subjectId, { at, action, place, note, source: "manual", subjectKind })
            }
            onDone={() => setOpen(false)}
          />
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <>
      <button type="button" {...trigger} onClick={() => setOpen(true)} />
      <EventComposeDialog
        subjectId={subjectId}
        subjectKind={subjectKind}
        defaultPlace={defaultPlace}
        placeSuggestions={placeSuggestions}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}

/**
 * The same Compose flow as a controlled modal — for triggers that aren't a
 * popover anchor (e.g. a "Log an event" item in the notes page menu).
 */
export function EventComposeDialog({
  subjectId,
  subjectKind = "event",
  defaultPlace = "",
  placeSuggestions = [],
  open,
  onOpenChange,
}: Omit<LogProps, "variant" | "label" | "inCard"> & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-app="events" className="gap-1">
        <DialogTitle>New entry</DialogTitle>
        {open ? (
          <ComposeForm
            submitLabel="Log"
            initial={{ place: defaultPlace }}
            placeSuggestions={placeSuggestions}
            onSubmit={({ action, at, place, note }) =>
              void logOccurrence(subjectId, { at, action, place, note, source: "manual", subjectKind })
            }
            onDone={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Edit an existing occurrence in the same Compose dialog as "add". */
export function EventEditDialog({
  occurrence,
  placeSuggestions = [],
  open,
  onOpenChange,
}: {
  occurrence: Occurrence | null;
  placeSuggestions?: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-app="events" className="gap-1">
        <DialogTitle>Edit entry</DialogTitle>
        {open && occurrence ? (
          <ComposeForm
            submitLabel="Save"
            submitIcon={Check}
            initial={{
              action: occurrence.action,
              at: occurrence.at ? new Date(occurrence.at) : null,
              place: occurrence.place,
              note: occurrence.note,
            }}
            placeSuggestions={placeSuggestions}
            onSubmit={({ action, at, place, note }) =>
              void updateOccurrence(occurrence.id, {
                at: at?.toISOString(),
                action: action.trim(),
                place: place.trim(),
                note: note.trim(),
              })
            }
            onDone={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** One line of the form: an icon, then its control, under a hairline. */
const ROW = "flex min-h-13 items-center gap-3 border-t border-border sm:min-h-11";
const ROW_ICON = "size-[18px] shrink-0 text-muted-foreground";
const ROW_INPUT = "h-13 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground sm:h-11 sm:text-sm";
/** A choice among a few, on the sheet itself. */
export const PILL = "inline-flex h-11 shrink-0 items-center rounded-full px-4 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8 sm:px-3";
export const PILL_ON = "bg-app text-on-app";
export const PILL_OFF = "bg-muted text-muted-foreground hover:text-foreground";
const TIME_INPUT = "h-11 w-9 bg-transparent text-center text-base tabular-nums outline-none focus:rounded-lg focus:bg-accent sm:h-8 sm:w-7 sm:text-sm";

/** `none` is an entry with no date, until one is picked. */
type Rel = "now" | "morning" | "yesterday" | "lastweek" | "none" | null;

/** Compose: action-first, date + time editable, place/note optional. Shared by add + edit. */
function ComposeForm({
  initial,
  placeSuggestions,
  submitLabel,
  submitIcon: SubmitIcon = Plus,
  onSubmit,
  onDone,
}: {
  initial?: { action?: string; at?: Date | null; place?: string; note?: string };
  placeSuggestions: string[];
  submitLabel: string;
  submitIcon?: React.ElementType;
  onSubmit: (v: { action: string; at: Date | null; place: string; note: string }) => void;
  onDone: () => void;
}) {
  const seed = initial?.at ?? new Date();
  const [action, setAction] = useState(initial?.action ?? "");
  const [date, setDate] = useState<Date>(seed);
  const [hours, setHours] = useState(seed.getHours());
  const [minutes, setMinutes] = useState(seed.getMinutes());
  const [place, setPlace] = useState(initial?.place ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [whenOpen, setWhenOpen] = useState(false);
  const [rel, setRel] = useState<Rel>(initial?.at ? null : initial?.at === null ? "none" : "now");
  const placeListId = useId();

  const combined = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes);
  const dayLabel = isToday(combined) ? "Today" : isYesterday(combined) ? "Yesterday" : format(combined, "MMM d");

  const h12 = ((hours + 11) % 12) + 1;
  const ampm = hours < 12 ? "AM" : "PM";

  // Uncommitted text while a field is focused (null = show the formatted value).
  // Lets you clear and retype freely without every keystroke snapping to a
  // clamped default; we commit live only when already in range, clamp on blur.
  const [hourDraft, setHourDraft] = useState<string | null>(null);
  const [minDraft, setMinDraft] = useState<string | null>(null);

  const setAmPm = (ap: "AM" | "PM") => {
    setHours((ap === "PM" ? (hours % 12) + 12 : hours % 12) % 24);
    setRel(null);
  };
  const editHour = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 2);
    setHourDraft(digits);
    const n = parseInt(digits, 10);
    if (n >= 1 && n <= 12) {
      setHours(ampm === "PM" ? (n % 12) + 12 : n % 12);
      setRel(null);
    }
  };
  const commitHour = () => {
    if (hourDraft === null) return;
    const n = parseInt(hourDraft, 10);
    if (!Number.isNaN(n)) {
      const nn = Math.min(12, Math.max(1, n)) % 12;
      setHours(ampm === "PM" ? nn + 12 : nn);
      setRel(null);
    }
    setHourDraft(null);
  };
  const editMin = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 2);
    setMinDraft(digits);
    const n = parseInt(digits, 10);
    if (n >= 0 && n <= 59) {
      setMinutes(n);
      setRel(null);
    }
  };
  const commitMin = () => {
    if (minDraft === null) return;
    const n = parseInt(minDraft, 10);
    if (!Number.isNaN(n)) {
      setMinutes(Math.min(59, Math.max(0, n)));
      setRel(null);
    }
    setMinDraft(null);
  };

  const applyRel = (r: Rel) => {
    const t = new Date();
    setRel(r);
    if (r === "now") {
      setDate(t);
      setHours(t.getHours());
      setMinutes(t.getMinutes());
    } else if (r === "morning") {
      setDate(t);
      setHours(9);
      setMinutes(0);
    } else if (r === "yesterday") {
      setDate(subDays(t, 1));
    } else if (r === "lastweek") {
      setDate(subDays(t, 7));
    }
  };

  const submit = () => {
    onSubmit({ action, at: rel === "none" ? null : combined, place, note });
    onDone();
  };

  const CHIPS: { rel: Exclude<Rel, "none" | null>; label: string }[] = [
    { rel: "now", label: "Now" },
    { rel: "morning", label: "This morning" },
    { rel: "yesterday", label: "Yesterday" },
    { rel: "lastweek", label: "Last week" },
  ];

  return (
    <div>
      <div className="py-3">
        <ActionInput value={action} onChange={setAction} variant="plain" placeholder="What happened?" autoFocus />
      </div>

      {/* When: a calm summary line that expands to calendar + time + quick chips. */}
      <button type="button" onClick={() => setWhenOpen((v) => !v)} aria-expanded={whenOpen} className={cn(ROW, "w-full text-left")}>
        <Clock className={ROW_ICON} />
        <span className="flex-1 text-base sm:text-sm">
          {rel === "none" ? "No date" : (
            <>
              {dayLabel}
              <span className="text-muted-foreground"> · {format(combined, "p")}</span>
            </>
          )}
        </span>
        <ChevronDown className={cn("size-[18px] text-muted-foreground transition-transform", whenOpen && "rotate-180")} />
      </button>

      {whenOpen ? (
        <div className="pb-3">
          <div className="mb-2 flex flex-wrap gap-1.5">
            {CHIPS.map((c) => (
              <button
                key={c.rel}
                type="button"
                onClick={() => applyRel(c.rel)}
                aria-pressed={rel === c.rel}
                className={cn(PILL, rel === c.rel ? PILL_ON : PILL_OFF)}
              >
                {c.label}
              </button>
            ))}
          </div>

          <Calendar
            mode="single"
            className="mx-auto bg-transparent px-0"
            selected={combined}
            onSelect={(d) => {
              if (d) {
                setDate(d);
                setRel(null);
              }
            }}
          />

          <div className="mt-1 flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Time</span>
            <div className="ml-auto inline-flex items-center rounded-full border border-input bg-field px-2">
              <input
                value={hourDraft ?? String(h12).padStart(2, "0")}
                onChange={(e) => editHour(e.target.value)}
                onFocus={(e) => e.target.select()}
                onBlur={commitHour}
                onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                inputMode="numeric"
                maxLength={2}
                aria-label="Hour"
                className={TIME_INPUT}
              />
              <span className="text-muted-foreground">:</span>
              <input
                value={minDraft ?? String(minutes).padStart(2, "0")}
                onChange={(e) => editMin(e.target.value)}
                onFocus={(e) => e.target.select()}
                onBlur={commitMin}
                onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                inputMode="numeric"
                maxLength={2}
                aria-label="Minute"
                className={TIME_INPUT}
              />
            </div>
            {(["AM", "PM"] as const).map((ap) => (
              <button
                key={ap}
                type="button"
                onClick={() => setAmPm(ap)}
                aria-pressed={ampm === ap}
                className={cn(PILL, ampm === ap ? PILL_ON : PILL_OFF)}
              >
                {ap}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className={ROW}>
        <MapPin className={ROW_ICON} />
        <input
          value={place}
          onChange={(e) => setPlace(e.target.value)}
          list={placeListId}
          placeholder="Where? (optional)"
          aria-label="Place"
          className={ROW_INPUT}
        />
        <datalist id={placeListId}>
          {placeSuggestions.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
      </div>

      <div className={ROW}>
        <StickyNote className={ROW_ICON} />
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Note (optional)"
          aria-label="Note"
          className={ROW_INPUT}
        />
      </div>

      <Button onClick={submit} className="mt-4 w-full max-sm:h-[52px] max-sm:text-base sm:h-10">
        <SubmitIcon /> {submitLabel}
      </Button>
    </div>
  );
}
