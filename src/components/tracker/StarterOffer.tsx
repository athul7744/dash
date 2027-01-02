"use client";

import { useState } from "react";

import { useToast } from "@/components/toast/ToastProvider";
import { Button } from "@/components/ui/button";
import { useStarters } from "@/hooks/use-starters";
import { logger } from "@/lib/shared/logger";
import { STARTERS_DECLINED_KEY } from "@/lib/shared/starter-id";
import { cn } from "@/lib/shared/utils";
import { getActivityDotClass } from "@/lib/tracker/activities";
import { addStarters } from "@/lib/tracker/starters";

/** Offers the ready-made activities and moods while there are none. Settings has them for later. */
export function StarterOffer() {
  const { ready, hasActivities, hasMoods, missing } = useStarters();
  const [declined, setDeclined] = useState(() => window.localStorage.getItem(STARTERS_DECLINED_KEY) === "1");
  const [adding, setAdding] = useState(false);
  const { toast } = useToast();

  if (!ready || declined || (hasActivities && hasMoods)) return null;

  const add = async () => {
    setAdding(true);
    try {
      await addStarters();
    } catch (error) {
      logger.error("Adding starters failed:", error);
      toast({ kind: "failed", message: "Couldn't add them. Nothing changed." });
    } finally {
      setAdding(false);
    }
  };
  const decline = () => {
    window.localStorage.setItem(STARTERS_DECLINED_KEY, "1");
    setDeclined(true);
  };

  const items = [
    ...missing.activities.map((a) => ({ name: a.name, color: a.color as string })),
    ...missing.moods.map((m) => ({ name: m.label, color: m.color as string })),
  ];

  return (
    <section aria-label="Starter set" className="mb-4 rounded-[18px] border border-border bg-card p-4 sm:p-5">
      <h2 className="font-heading text-lg leading-tight font-semibold">Start with a ready-made set?</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Activities to paint your hours with, and moods to rate your days. You can change or delete any of them, or add this set later from Settings.
      </p>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
        {items.map((item) => (
          <li key={item.name} className="flex items-center gap-1.5">
            <span className={cn("size-2.5 rounded-full", getActivityDotClass(item.color))} aria-hidden />
            {item.name}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex gap-2">
        <Button onClick={() => void add()} disabled={adding}>{adding ? "Adding…" : "Add this set"}</Button>
        <Button variant="ghost" onClick={decline} disabled={adding}>No thanks</Button>
      </div>
    </section>
  );
}
