"use client";

import { useState } from "react";
import { differenceInCalendarDays, format, isSameDay } from "date-fns";
import { Bell, BellRing } from "lucide-react";

import { CardPanel } from "@/components/shell/CardPanel";
import { RemindFields } from "@/components/tasks/RemindFields";
import { useDerivedState } from "@/hooks/use-derived-state";
import { useTaskReminders } from "@/hooks/use-task-reminders";
import { logger } from "@/lib/shared/logger";
import { IS_ANDROID_BUILD } from "@/lib/shared/storage-mode";
import { cn } from "@/lib/shared/utils";
import { describeRemind, remindTimes, type RemindPlan } from "@/lib/tasks/remind-plan";
import { setTaskReminders } from "@/lib/tasks/task-reminders";

interface BellProps {
  due: Date;
  open: boolean;
  /** The id of its `RemindPanel`. */
  controls: string;
  onToggle: () => void;
}

/**
 * A bell beside a task's priority, with the day of the next reminder. A narrow
 * `@container/card` has room for the bell alone. Opens and closes its `RemindPanel`.
 */
export function RemindButton({ plan, due, open, controls, onToggle }: BellProps & { plan: RemindPlan | null }) {
  const [now] = useState(() => new Date());
  const next = plan ? remindTimes(plan, due).find((time) => time > now) : undefined;
  const Icon = plan ? BellRing : Bell;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={controls}
      aria-label={next ? `Reminders, next ${format(next, "EEEE d MMMM")}` : "Reminders"}
      title={next ? `Next reminder ${format(next, "EEEE d MMMM")}` : "Reminders"}
      className={cn(
        "relative flex h-6 min-w-6 shrink-0 items-center justify-center gap-1 rounded-full text-xs leading-none font-semibold whitespace-nowrap outline-none transition-colors after:absolute after:-inset-y-2.5 after:-right-1 after:-left-4 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
        next ? "text-app" : open ? "text-foreground" : "text-muted-foreground",
      )}
    >
      <Icon className="size-4" aria-hidden />
      {next ? (
        <span className="@max-[250px]/card:hidden">
          {isSameDay(next, now) ? "Today" : format(next, differenceInCalendarDays(next, now) < 7 ? "EEE" : "d MMM")}
        </span>
      ) : null}
    </button>
  );
}

interface PanelProps {
  id: string;
  due: Date;
  open: boolean;
  onClose: () => void;
  className?: string;
}

/** When to be reminded, and what that comes to. */
export function RemindPanel({ plan, due, onChange, ...panel }: PanelProps & { plan: RemindPlan | null; onChange: (plan: RemindPlan | null) => void }) {
  return (
    <CardPanel title="Reminders" {...panel}>
      <RemindFields plan={plan} onChange={onChange} />
      {plan ? (
        <div className="border-t border-border pt-2.5 text-[13px] leading-snug text-muted-foreground">
          <p role="status">{describeRemind(plan, due, new Date())}</p>
          {IS_ANDROID_BUILD ? null : <p className="mt-1">Dash for Android rings them, on a phone that syncs.</p>}
        </div>
      ) : null}
    </CardPanel>
  );
}

/** The bell of a task that is saved. */
export function TaskRemindButton({ taskId, ...bell }: BellProps & { taskId: string }) {
  return <RemindButton plan={useTaskReminders(taskId)} {...bell} />;
}

/** The panel of a task that is saved. */
export function TaskRemindPanel({ taskId, ...panel }: PanelProps & { taskId: string }) {
  // Shown at once, and again from the database when it changes there.
  const [plan, setPlan] = useDerivedState(JSON.stringify(useTaskReminders(taskId)), (saved): RemindPlan | null => JSON.parse(saved));
  return (
    <RemindPanel
      plan={plan}
      onChange={(next) => {
        setPlan(next);
        setTaskReminders(taskId, next).catch((error) => logger.error("Saving a task's reminders failed:", error));
      }}
      {...panel}
    />
  );
}
