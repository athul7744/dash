"use client";

import { useEffect, useState } from "react";
import { CalendarRange, MoonStar, Shapes, Sunrise, Sunset } from "lucide-react";
import { v4 as uuidv4 } from "uuid";

import { FormHead } from "@/components/shell/FormHead";
import { useToast } from "@/components/toast/ToastProvider";
import { YearSelect } from "@/components/tracker/YearSelect";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { FORM_ICON, FORM_ROW, FORM_SUBMIT, FORM_TITLE } from "@/components/ui/form-rows";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import type { GridStep } from "@/hooks/use-grid-history";
import { db } from "@/lib/powersync/db";
import type { ActivityType } from "@/lib/powersync/AppSchema";
import { getCurrentUserId } from "@/lib/shared/auth";
import { logger } from "@/lib/shared/logger";
import { cn } from "@/lib/shared/utils";
import { getActivityDotClass } from "@/lib/tracker/activities";
import { emptyHours, fillYear, hoursFromTo } from "@/lib/tracker/fill-year";

/** Stands for a Sleep activity that isn't there yet, and is made on filling. */
const NEW_SLEEP = { name: "Sleep", color: "slate" };

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const clock = (hour: number) => `${String(hour).padStart(2, "0")}:00`;
const PICKER = "ml-auto w-auto gap-1.5 rounded-full bg-field px-4 tabular-nums";

function HourSelect({ label, value, onChange }: { label: string; value: number; onChange: (hour: number) => void }) {
  return (
    <Select value={value} onValueChange={(hour: number | null) => hour !== null && onChange(hour)}>
      <SelectTrigger aria-label={`${label}, ${clock(value)}`} className={PICKER}>{clock(value)}</SelectTrigger>
      <SelectContent>
        {HOURS.map((hour) => (
          <SelectItem key={hour} value={hour}>{clock(hour)}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * Tracks the same hours every day of a year in one go: sleep, for nearly everyone.
 * Only empty hours are filled, and it says how many before doing it.
 */
export function FillYearDialog({
  open,
  onOpenChange,
  activities,
  onFilled,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activities: readonly ActivityType[];
  onFilled: (step: GridStep) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 sm:max-w-md">
        <FillYearForm activities={activities} onFilled={onFilled} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function FillYearForm({ activities, onFilled, onDone }: { activities: readonly ActivityType[]; onFilled: (step: GridStep) => void; onDone: () => void }) {
  const { toast } = useToast();
  const sleep = activities.find((a) => a.category === "sleep") ?? activities.find((a) => /sleep/i.test(a.name ?? ""));
  const choices = [
    ...(sleep ? [] : [NEW_SLEEP]),
    ...activities.map((a) => ({ name: a.name ?? "", color: a.color ?? "teal" })),
  ];
  const [name, setName] = useState(sleep?.name ?? NEW_SLEEP.name);
  const chosen = choices.find((choice) => choice.name === name) ?? choices[0];
  const isNew = !sleep && chosen === choices[0];

  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [from, setFrom] = useState(23);
  const [to, setTo] = useState(7);
  const [busy, setBusy] = useState(false);

  const nightly = hoursFromTo(from, to).length;
  const asked = `${year}|${from}|${to}`;
  const [counted, setCounted] = useState<{ asked: string; count: number } | null>(null);
  const count = counted?.asked === asked ? counted.count : null;
  useEffect(() => {
    let active = true;
    emptyHours(year, hoursFromTo(from, to))
      .then((empty) => active && setCounted({ asked, count: empty.length }))
      .catch((error) => logger.error("Counting the year's empty hours failed:", error));
    return () => {
      active = false;
    };
  }, [asked, year, from, to]);

  const fill = async () => {
    setBusy(true);
    try {
      if (isNew) {
        await db.execute(`INSERT INTO activity_types (id, user_id, name, color, category, created_at) VALUES (?, ?, ?, ?, 'sleep', datetime('now'))`, [
          uuidv4(),
          await getCurrentUserId(),
          NEW_SLEEP.name,
          NEW_SLEEP.color,
        ]);
      }
      const { count, undo, redo } = await fillYear(chosen.name, year, hoursFromTo(from, to));
      onFilled({ undo, redo });
      onDone();
      toast({ kind: "done", message: `Added ${count.toLocaleString()} hours of ${chosen.name} to ${year}.` });
    } catch (error) {
      logger.error("Filling the year failed:", error);
      toast({ kind: "failed", message: "Couldn't fill the year. No hours were added." });
      setBusy(false);
    }
  };

  const total = nightly * (new Date(year, 1, 29).getMonth() === 1 ? 366 : 365);

  return (
    <>
      <FormHead mark={MoonStar} title={<DialogTitle className={FORM_TITLE}>Fill a year</DialogTitle>}>
        <p className="font-heading text-[27px] leading-[1.2] font-bold tracking-tight">
          {nightly === 0 ? "Pick two different times" : `${nightly} ${nightly === 1 ? "hour" : "hours"} of ${chosen.name}, every day`}
        </p>
      </FormHead>

      <div className="min-w-0 py-2">
        <div className={FORM_ROW}>
          <Shapes className={FORM_ICON} aria-hidden />
          <span className="shrink-0">Activity</span>
          <Select value={chosen.name} onValueChange={(next: string | null) => next && setName(next)}>
            <SelectTrigger aria-label={`Activity, ${chosen.name}`} className={cn(PICKER, "min-w-0")}>
              <span className={cn("size-2.5 shrink-0 rounded-full", getActivityDotClass(chosen.color))} aria-hidden />
              <span className="truncate">{chosen.name}</span>
            </SelectTrigger>
            <SelectContent>
              {choices.map((choice) => (
                <SelectItem key={choice.name} value={choice.name}>
                  {choice.name}
                  {choice === NEW_SLEEP ? <span className="text-muted-foreground">new</span> : null}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className={FORM_ROW}>
          <Sunset className={FORM_ICON} aria-hidden />
          <span className="shrink-0">From</span>
          <HourSelect label="From" value={from} onChange={setFrom} />
        </div>
        <div className={FORM_ROW}>
          <Sunrise className={FORM_ICON} aria-hidden />
          <span className="shrink-0">Until</span>
          <HourSelect label="Until" value={to} onChange={setTo} />
        </div>
        <div className={FORM_ROW}>
          <CalendarRange className={FORM_ICON} aria-hidden />
          <span className="shrink-0">Year</span>
          <YearSelect className="ml-auto" years={Array.from({ length: 7 }, (_, i) => thisYear - 5 + i)} value={year} onChange={setYear} />
        </div>
      </div>

      <p aria-live="polite" className="pb-4 text-sm leading-relaxed text-muted-foreground">
        Fills 1 January to 31 December, days to come included. Hours you already tracked stay as they are
        {count !== null && total > count ? ` (${(total - count).toLocaleString()} of them)` : ""}.
      </p>

      <Button onClick={() => void fill()} disabled={busy || !count} className={FORM_SUBMIT}>
        {busy ? "Adding…" : count === 0 && nightly > 0 ? "Nothing left to fill" : count ? `Add ${count.toLocaleString()} hours` : "Add hours"}
      </Button>
    </>
  );
}
