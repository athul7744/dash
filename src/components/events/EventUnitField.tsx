"use client";

import { useState } from "react";
import { Ruler } from "lucide-react";

import { updateEvent, type EventItem } from "@/lib/events/events";

/** What an entry's amount is in. With one set, the log form asks how much, and the page adds it up. */
export function EventUnitField({ event }: { event: EventItem }) {
  const [draft, setDraft] = useState(event.unit);
  const save = () => {
    const unit = draft.trim();
    setDraft(unit);
    if (unit !== event.unit) void updateEvent(event.id, { unit });
  };
  return (
    <label className="flex min-h-14 items-center gap-3 rounded-[18px] border border-border bg-card px-4 text-[15px]">
      <Ruler className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
      <span className="shrink-0 text-muted-foreground">Measured in</span>
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        maxLength={12}
        placeholder="₹, km, hours…"
        className="min-w-0 flex-1 bg-transparent py-3 font-medium outline-none placeholder:font-normal placeholder:text-muted-foreground"
      />
    </label>
  );
}
