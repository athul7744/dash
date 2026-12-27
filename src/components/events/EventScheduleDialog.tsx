"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Bell, CalendarClock, CalendarOff, Calendar as CalendarIcon, ChevronDown, Flag, Link2, Power, Type } from "lucide-react";

import { PILL, PILL_OFF, PILL_ON } from "@/components/events/EventLogNow";
import { SectionLabel } from "@/components/shell/SectionLabel";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/toast/ToastProvider";
import { toggleActive, updateEvent, type EventItem, type EventPriority } from "@/lib/events/events";
import type { EventSchedule } from "@/lib/events/schedule";
import { cn } from "@/lib/shared/utils";
import { normalizeUrl, PRIORITY_COLORS, PRIORITY_LEVELS } from "@/lib/tasks/tasks";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const days31 = Array.from({ length: 31 }, (_, i) => i + 1);

const ROW = "flex min-h-13 items-center gap-3 border-t border-border text-base sm:min-h-11 sm:text-sm";
const ICON = "size-[18px] shrink-0 text-muted-foreground";
const MINI = "gap-1.5 bg-field";
const FIELD = "h-13 min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-muted-foreground sm:h-11";
const NUMBER = "h-11 w-16 rounded-full border border-input bg-field text-center text-base tabular-nums text-foreground outline-none focus:border-app sm:h-8 sm:w-14 sm:text-sm";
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

/**
 * The schedule builder for one event. Two calm sections — **Repeat** (frequency
 * + its parameter) and **Task** (what the generated task looks like: name, link,
 * lead time, priority, pause) — hairline-divided rows. Writes
 * are immediate; removing a schedule raises an undo toast.
 */
export function EventScheduleDialog({
  event,
  open,
  onOpenChange,
}: {
  event: EventItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const s = event.schedule;
  const { toast } = useToast();
  const [daysBefore, setDaysBefore] = useState(String(event.daysBefore));
  const [taskTitle, setTaskTitle] = useState(event.taskTitle);
  const [taskLink, setTaskLink] = useState(event.taskLink);
  const [freqOpen, setFreqOpen] = useState(!s); // open when there's nothing to summarize yet
  const save = (next: EventSchedule | null) => void updateEvent(event.id, { schedule: next });

  const changeFreq = (freq: FreqValue) => {
    const today = new Date();
    switch (freq) {
      case "interval":
        return save({ freq: "interval", days: 7 });
      case "once":
        return save({ freq: "once", date: format(today, "yyyy-MM-dd") });
      case "weekly":
        return save({ freq: "weekly", weekday: today.getDay() });
      case "monthly":
        return save({ freq: "monthly", day: today.getDate() });
      case "yearly":
        return save({ freq: "yearly", month: today.getMonth(), day: today.getDate() });
    }
  };

  const removeSchedule = () => {
    const prev = s;
    void updateEvent(event.id, { schedule: null });
    toast({
      message: "Schedule removed",
      actionLabel: "Undo",
      onAction: () => {
        if (prev) void updateEvent(event.id, { schedule: prev });
      },
    });
  };

  const commitTaskTitle = () => {
    const next = taskTitle.trim();
    if (next === event.taskTitle) return;
    setTaskTitle(next);
    void updateEvent(event.id, { taskTitle: next });
  };

  const commitTaskLink = () => {
    const next = normalizeUrl(taskLink);
    if (next === event.taskLink) return;
    setTaskLink(next);
    void updateEvent(event.id, { taskLink: next });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-app="events" className="gap-3 sm:max-w-md">
        <DialogTitle>Schedule</DialogTitle>

        <div>
          {/* Repeat: a calm summary line that expands to pills + one parameter. */}
          <button type="button" onClick={() => setFreqOpen((v) => !v)} aria-expanded={freqOpen} className={cn(ROW, "w-full border-t-0 text-left")}>
            <CalendarClock className={ICON} />
            <span className="min-w-0 flex-1">
              Repeat <span className="text-muted-foreground">· {freqSummary(s)}</span>
            </span>
            <ChevronDown className={cn("size-[18px] shrink-0 text-muted-foreground transition-transform", freqOpen && "rotate-180")} />
          </button>

          {freqOpen ? (
            <div>
              <div className="flex flex-wrap gap-1.5 pt-0.5 pb-3">
                {FREQS.map((f) => {
                  const on = s?.freq === f.value;
                  return (
                    <button key={f.value} type="button" onClick={() => changeFreq(f.value)} aria-pressed={on} className={cn(PILL, on ? PILL_ON : PILL_OFF)}>
                      {f.label}
                    </button>
                  );
                })}
              </div>

              {s ? <ParamControl schedule={s} onSave={save} /> : null}

              {s ? (
                <button
                  type="button"
                  onClick={removeSchedule}
                  className={cn(ROW, "w-full text-left text-muted-foreground transition-colors hover:text-foreground")}
                >
                  <CalendarOff className={ICON} />
                  Remove schedule, keep the log
                </button>
              ) : null}
            </div>
          ) : null}

          {/* Task: what the generated task looks like — only once a schedule exists. */}
          {s ? (
            <>
              <SectionLabel className="border-t border-border pt-4 pb-2">Task</SectionLabel>

              <div className={cn(ROW, "border-t-0")}>
                <Type className={ICON} />
                <span className="shrink-0">Name</span>
                <input
                  type="text"
                  value={taskTitle}
                  placeholder={event.title.trim() || "Task name"}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  onBlur={commitTaskTitle}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
                  }}
                  aria-label="Task name"
                  className={FIELD}
                />
              </div>

              <div className={ROW}>
                <Link2 className={ICON} />
                <span className="shrink-0">Link</span>
                <input
                  type="text"
                  value={taskLink}
                  placeholder={event.link.trim() || "https://…"}
                  onChange={(e) => setTaskLink(e.target.value)}
                  onBlur={commitTaskLink}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
                  }}
                  aria-label="Task link"
                  className={FIELD}
                />
              </div>

              <label className={ROW}>
                <Bell className={ICON} />
                <span className="flex-1">Days before it&rsquo;s due</span>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={daysBefore}
                  onChange={(e) => {
                    setDaysBefore(e.target.value);
                    void updateEvent(event.id, { daysBefore: clampDays(e.target.value) });
                  }}
                  aria-label="Days before due"
                  className={NUMBER}
                />
              </label>

              <div className={ROW}>
                <Flag className={ICON} />
                <span className="flex-1">Priority</span>
                <Select value={event.priority} onValueChange={(v) => void updateEvent(event.id, { priority: v as EventPriority })}>
                  <SelectTrigger size="sm" aria-label="Priority" className={cn(MINI, "capitalize")}>
                    <span className={cn("inline-block size-2.5 rounded-full", PRIORITY_COLORS[event.priority].bg)} />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end">
                    {PRIORITY_LEVELS.map((p) => (
                      <SelectItem key={p} value={p}>
                        <span className="flex items-center gap-2 capitalize">
                          <span className={cn("inline-block size-2.5 rounded-full", PRIORITY_COLORS[p].bg)} />
                          {p}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className={ROW}>
                <Power className={ICON} />
                <span className="min-w-0 flex-1">{event.active ? "Making tasks" : "Paused"}</span>
                <Switch
                  checked={event.active}
                  aria-label={event.active ? "Pause scheduling" : "Resume scheduling"}
                  onCheckedChange={() => void toggleActive(event.id)}
                />
              </div>
            </>
          ) : null}
        </div>

        <p className="text-[13px] text-muted-foreground">
          {s ? "Makes a task each time round. Saves as you go." : "No schedule yet: it only keeps a log and makes no tasks."}
        </p>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
          className={NUMBER}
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
            <SelectValue />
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
            <SelectValue />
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
            <SelectValue />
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
            <SelectValue />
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

function clampDays(value: string): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(60, n);
}
