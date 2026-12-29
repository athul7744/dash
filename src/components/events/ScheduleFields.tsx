"use client";

import { useState, type ReactNode } from "react";
import { format } from "date-fns";
import { CalendarClock, Calendar as CalendarIcon, ChevronDown } from "lucide-react";

import { Calendar } from "@/components/ui/calendar";
import { FORM_ICON, FORM_NUMBER, FORM_ROW, PILL, PILL_OFF, PILL_ON } from "@/components/ui/form-rows";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { EventSchedule } from "@/lib/events/schedule";
import { cn } from "@/lib/shared/utils";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const days31 = Array.from({ length: 31 }, (_, i) => i + 1);

const MINI = "gap-1.5 bg-field";
const PARAM = "flex flex-wrap items-center gap-2 pb-3 text-base text-muted-foreground sm:text-sm";

type FreqValue = EventSchedule["freq"];
const FREQS: Array<{ value: FreqValue; label: string }> = [
  { value: "interval", label: "Interval" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
  { value: "once", label: "Once" },
];

/** Short cadence phrase for the collapsed summary line. */
function freqSummary(s: EventSchedule | null): string {
  if (!s) return "Never";
  switch (s.freq) {
    case "interval":
      return s.days === 1 ? "Every day" : `Every ${s.days} days`;
    case "weekly":
      return `Weekly · ${WEEKDAYS[s.weekday]}`;
    case "monthly":
      return `Monthly · day ${s.day}`;
    case "yearly":
      return `Yearly · ${MONTHS[s.month]} ${s.day}`;
    case "once":
      return `Once · ${format(new Date(`${s.date}T00:00:00`), "PP")}`;
  }
}

/** How an event repeats: a line that says it, opening to the choices and the one number or date each needs. */
export function ScheduleFields({
  value: s,
  onChange,
  onClear,
  defaultOpen = false,
  children,
}: {
  value: EventSchedule | null;
  onChange: (next: EventSchedule) => void;
  /** Offers "Never" among the choices. */
  onClear?: () => void;
  defaultOpen?: boolean;
  /** Shown last, while it is open. */
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  const changeFreq = (freq: FreqValue) => {
    const today = new Date();
    switch (freq) {
      case "interval":
        return onChange({ freq: "interval", days: 7 });
      case "once":
        return onChange({ freq: "once", date: format(today, "yyyy-MM-dd") });
      case "weekly":
        return onChange({ freq: "weekly", weekday: today.getDay() });
      case "monthly":
        return onChange({ freq: "monthly", day: today.getDate() });
      case "yearly":
        return onChange({ freq: "yearly", month: today.getMonth(), day: today.getDate() });
    }
  };

  return (
    <>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className={cn(FORM_ROW, "w-full text-left")}>
        <CalendarClock className={FORM_ICON} aria-hidden />
        <span className="min-w-0 flex-1">
          Repeat <span className="text-muted-foreground">· {freqSummary(s)}</span>
        </span>
        <ChevronDown className={cn("size-[18px] shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {open ? (
        <div className="animate-fade-slide-in">
          <div className="flex flex-wrap gap-1.5 pt-0.5 pb-3">
            {onClear ? (
              <button type="button" onClick={onClear} aria-pressed={!s} className={cn(PILL, s ? PILL_OFF : PILL_ON)}>
                Never
              </button>
            ) : null}
            {FREQS.map((f) => {
              const on = s?.freq === f.value;
              return (
                <button key={f.value} type="button" onClick={() => changeFreq(f.value)} aria-pressed={on} className={cn(PILL, on ? PILL_ON : PILL_OFF)}>
                  {f.label}
                </button>
              );
            })}
          </div>
          {s ? <ParamControl schedule={s} onSave={onChange} /> : null}
          {children}
        </div>
      ) : null}
    </>
  );
}

/** The single parameter control for the active frequency. */
function ParamControl({ schedule: s, onSave }: { schedule: EventSchedule; onSave: (next: EventSchedule) => void }) {
  if (s.freq === "interval") {
    return (
      <div className={PARAM}>
        every
        <input
          type="number"
          min={1}
          max={365}
          value={s.days}
          onChange={(e) => onSave({ freq: "interval", days: Math.max(1, Math.min(365, Math.floor(Number(e.target.value)) || 1)) })}
          aria-label="Interval in days"
          className={FORM_NUMBER}
        />
        days
      </div>
    );
  }
  if (s.freq === "weekly") {
    return (
      <div className={PARAM}>
        on
        <Select value={String(s.weekday)} onValueChange={(v) => onSave({ freq: "weekly", weekday: Number(v) })}>
          <SelectTrigger size="sm" aria-label="Weekday" className={MINI}>
            <SelectValue>{WEEKDAYS[s.weekday]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {WEEKDAYS.map((name, i) => (
              <SelectItem key={i} value={String(i)}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  }
  if (s.freq === "monthly") {
    return (
      <div className={PARAM}>
        on day
        <Select value={String(s.day)} onValueChange={(v) => onSave({ freq: "monthly", day: Number(v) })}>
          <SelectTrigger size="sm" aria-label="Day of the month" className={MINI}>
            <SelectValue>Day {s.day}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {days31.map((d) => (
              <SelectItem key={d} value={String(d)}>
                Day {d}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  }
  if (s.freq === "yearly") {
    return (
      <div className={PARAM}>
        on
        <Select value={String(s.month)} onValueChange={(v) => onSave({ freq: "yearly", month: Number(v), day: s.day })}>
          <SelectTrigger size="sm" aria-label="Month" className={MINI}>
            <SelectValue>{MONTHS[s.month]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {MONTHS.map((name, i) => (
              <SelectItem key={i} value={String(i)}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={String(s.day)} onValueChange={(v) => onSave({ freq: "yearly", month: s.month, day: Number(v) })}>
          <SelectTrigger size="sm" aria-label="Day of the month" className={MINI}>
            <SelectValue>{s.day}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {days31.map((d) => (
              <SelectItem key={d} value={String(d)}>
                {d}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  }
  return <OnceDate date={s.date} onPick={(date) => onSave({ freq: "once", date })} />;
}

function OnceDate({ date, onPick }: { date: string; onPick: (date: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={PARAM}>
      on
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger className="inline-flex h-11 items-center gap-2 rounded-full border border-input bg-field px-4 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8 sm:px-3">
          <CalendarIcon className="size-4 text-muted-foreground" />
          {format(new Date(`${date}T00:00:00`), "PP")}
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={new Date(`${date}T00:00:00`)}
            onSelect={(d) => {
              if (d) onPick(format(d, "yyyy-MM-dd"));
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
