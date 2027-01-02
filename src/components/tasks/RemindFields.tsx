"use client";

import { useState } from "react";
import { AlarmClock, BellRing, Repeat } from "lucide-react";

import { ReminderAccess } from "@/components/tasks/DueTimeRow";
import { FORM_ICON, FORM_NUMBER, FORM_ROW } from "@/components/ui/form-rows";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { IS_ANDROID_BUILD } from "@/lib/shared/storage-mode";
import { DEFAULT_REMIND, MAX_REMIND_DAYS, type RemindPlan } from "@/lib/tasks/remind-plan";

const REPEATS: Record<string, string> = { 0: "Once", 1: "Every day", 2: "Every 2 days", 3: "Every 3 days", 7: "Every week" };

/** When to be told of a task ahead of its due date: on a task itself, or on the event that makes it. */
export function RemindFields({ plan, label = "Remind me ahead", onChange }: { plan: RemindPlan | null; label?: string; onChange: (plan: RemindPlan | null) => void }) {
  const [start, setStart] = useState(String(plan?.start ?? DEFAULT_REMIND.start));
  return (
    <>
      <label className={FORM_ROW}>
        <BellRing className={FORM_ICON} aria-hidden />
        <span className="flex-1">{label}</span>
        <Switch
          checked={plan !== null}
          onCheckedChange={(on) => {
            setStart(String(DEFAULT_REMIND.start));
            onChange(on ? DEFAULT_REMIND : null);
          }}
        />
      </label>
      {plan ? (
        <>
          <label className={FORM_ROW}>
            <span className="flex-1 pl-[30px]">Days before</span>
            <input
              type="number"
              min={1}
              max={MAX_REMIND_DAYS}
              value={start}
              onChange={(event) => {
                setStart(event.target.value);
                const days = Math.floor(Number(event.target.value));
                if (days >= 1) onChange({ ...plan, start: Math.min(MAX_REMIND_DAYS, days) });
              }}
              // An empty or odd number was never saved: show the one that was.
              onBlur={() => setStart(String(plan.start))}
              aria-label="Days before it’s due"
              className={FORM_NUMBER}
            />
          </label>
          <div className={FORM_ROW}>
            <Repeat className={FORM_ICON} aria-hidden />
            <span className="flex-1">Repeat</span>
            <Select value={String(plan.every)} onValueChange={(every) => onChange({ ...plan, every: Number(every) })}>
              <SelectTrigger size="sm" aria-label="Repeat" className="bg-field">
                <SelectValue>{(every: string) => REPEATS[every] ?? `Every ${every} days`}</SelectValue>
              </SelectTrigger>
              <SelectContent align="end">
                {Object.entries(REPEATS).map(([every, name]) => <SelectItem key={every} value={every}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <label className={FORM_ROW}>
            <AlarmClock className={FORM_ICON} aria-hidden />
            <span className="flex-1">At</span>
            <input
              type="time"
              value={plan.at}
              onChange={(event) => event.target.value && onChange({ ...plan, at: event.target.value })}
              aria-label="Remind me at"
              className="h-11 rounded-full bg-muted px-3.5 text-base tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:text-sm"
            />
          </label>
          {IS_ANDROID_BUILD ? <ReminderAccess /> : null}
        </>
      ) : null}
    </>
  );
}
