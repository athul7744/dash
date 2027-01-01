import { AlarmClock, X } from "lucide-react";

/** The time a task is due, under its calendar. Shown here; the Android app reminds at it. */
export function DueTimeRow({ time, onChange }: { time: string | null; onChange: (time: string | null) => void }) {
  return (
    <div className="sticky bottom-0 flex h-11 items-center gap-2.5 border-t border-border bg-popover px-3 text-sm">
      <AlarmClock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <label htmlFor="due-time" className="flex-1">Time</label>
      <input
        id="due-time"
        type="time"
        value={time ?? ""}
        onChange={(event) => onChange(event.target.value || null)}
        className="h-9 rounded-full bg-muted px-3 text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      {time ? (
        <button type="button" onClick={() => onChange(null)} aria-label="Remove the time" className="relative -mr-1.5 grid size-8 place-items-center rounded-full text-muted-foreground outline-none after:absolute after:-inset-1.5 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
