"use client";

import { useState } from "react";

import { useToast } from "@/components/toast/ToastProvider";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useCachedQuery } from "@/hooks/use-cached-query";
import { logger } from "@/lib/shared/logger";
import { removeStarterSet, STARTER_SET_SQL } from "@/lib/shared/starter-set";

/** What is left of what Dash made: the examples, and all that removing the set would take. */
export function useStarterSet(): { examples: number; removable: number } {
  const { data } = useCachedQuery<{ examples: number; removable: number }>(STARTER_SET_SQL);
  return { examples: data[0]?.examples ?? 0, removable: data[0]?.removable ?? 0 };
}

export function RemoveStartersDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  const remove = async () => {
    setBusy(true);
    try {
      await removeStarterSet();
      toast({ kind: "gone", message: "Starter set removed." });
    } catch (error) {
      logger.error("Removing the starter set failed:", error);
      toast({ kind: "failed", message: "Couldn't remove all of it. Try again." });
    } finally {
      setBusy(false);
      onOpenChange(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove the starter set?</AlertDialogTitle>
          <AlertDialogDescription>
            This deletes every example for good, even one you changed, and the starter activities and moods you haven&apos;t used. What you made yourself stays.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction destructive disabled={busy} onClick={() => void remove()}>{busy ? "Removing…" : "Remove it all"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
