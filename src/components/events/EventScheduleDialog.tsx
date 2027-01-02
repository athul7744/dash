"use client";

import { useState } from "react";
import { CalendarOff, CalendarPlus, Flag, Link2, Power, Type } from "lucide-react";

import { ScheduleFields } from "@/components/events/ScheduleFields";
import { RemindFields } from "@/components/tasks/RemindFields";
import { SectionLabel } from "@/components/shell/SectionLabel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FORM_ICON, FORM_INPUT, FORM_NUMBER, FORM_ROW } from "@/components/ui/form-rows";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/toast/ToastProvider";
import { toggleActive, updateEvent, type EventItem, type EventPriority } from "@/lib/events/events";
import type { EventSchedule } from "@/lib/events/schedule";
import { cn } from "@/lib/shared/utils";
import { normalizeUrl, PRIORITY_COLORS, PRIORITY_LEVELS } from "@/lib/tasks/tasks";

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
  const save = (next: EventSchedule) => void updateEvent(event.id, { schedule: next });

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
      <DialogContent data-app="events" className="grid-rows-[auto_minmax(0,1fr)_auto] gap-3 max-sm:overflow-hidden sm:max-h-[85dvh] sm:max-w-md">
        <DialogTitle>Schedule</DialogTitle>

        {/* Only the fields scroll, so Done is always in reach. */}
        <div className="-mx-1 min-h-0 overflow-y-auto overscroll-contain px-1">
          {/* Open when there's nothing to say yet. */}
          <ScheduleFields value={s} onChange={save} defaultOpen={!s}>
            {s ? (
              <button type="button" onClick={removeSchedule} className={cn(FORM_ROW, "w-full text-left text-muted-foreground transition-colors hover:text-foreground")}>
                <CalendarOff className={FORM_ICON} />
                Remove schedule, keep the log
              </button>
            ) : null}
          </ScheduleFields>

          {/* Task: what the generated task looks like — only once a schedule exists. */}
          {s ? (
            <>
              <SectionLabel className="border-t border-border pt-4 pb-2">Task</SectionLabel>

              <div className={cn(FORM_ROW, "border-t-0")}>
                <Type className={FORM_ICON} />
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
                  className={FORM_INPUT}
                />
              </div>

              <div className={FORM_ROW}>
                <Link2 className={FORM_ICON} />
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
                  className={FORM_INPUT}
                />
              </div>

              <label className={FORM_ROW}>
                <CalendarPlus className={FORM_ICON} />
                <span className="flex-1">Add it days ahead</span>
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
                  className={FORM_NUMBER}
                />
              </label>

              <RemindFields label="Remind me of it ahead" plan={event.remind} onChange={(remind) => void updateEvent(event.id, { remind })} />

              <div className={FORM_ROW}>
                <Flag className={FORM_ICON} />
                <span className="flex-1">Priority</span>
                <Select value={event.priority} onValueChange={(v) => void updateEvent(event.id, { priority: v as EventPriority })}>
                  <SelectTrigger size="sm" aria-label="Priority" className={"gap-1.5 bg-field capitalize"}>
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

              <div className={FORM_ROW}>
                <Power className={FORM_ICON} />
                <span className="min-w-0 flex-1">{event.active ? "Making tasks" : "Paused"}</span>
                <Switch
                  checked={event.active}
                  aria-label={event.active ? "Pause scheduling" : "Resume scheduling"}
                  onCheckedChange={() => void toggleActive(event.id)}
                />
              </div>
            </>
          ) : null}

          <p className="pt-3 text-[13px] text-muted-foreground">
            {s ? event.remind && event.remind.start > event.daysBefore ? `Makes a task each time round, ${event.remind.start} days ahead for its first reminder. Saves as you go.` : "Makes a task each time round. Saves as you go." : "No schedule yet: it only keeps a log and makes no tasks."}
          </p>
        </div>

        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function clampDays(value: string): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(60, n);
}
