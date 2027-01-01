"use client";

import { useToast } from "@/components/toast/ToastProvider";
import { skipOccurrence } from "@/lib/events/materialize";
import type { EventItem } from "@/lib/events/events";
import { logger } from "@/lib/shared/logger";

/** Whether an event has a next round to pass over: one that repeats, and isn't paused. */
export const canSkip = (event: EventItem) => event.active && event.schedule !== null && event.schedule.freq !== "once";

/** Passes over an event's next round, with an Undo. */
export function useSkipEvent(): (eventId: string) => Promise<void> {
  const { toast } = useToast();
  return async (eventId) => {
    try {
      const undo = await skipOccurrence(eventId);
      if (!undo) return;
      toast({ message: "Skipped this time", kind: "done", actionLabel: "Undo", onAction: () => void undo().catch((error) => logger.error("Undoing a skip failed:", error)) });
    } catch (error) {
      logger.error("Skipping an event failed:", error);
      toast({ message: "Couldn't skip it.", kind: "failed" });
    }
  };
}
