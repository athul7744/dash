"use client";

import { useCallback } from "react";

import { useToast } from "@/components/toast/ToastProvider";
import { short } from "@/hooks/use-trash-action";
import { stripRefs } from "@/lib/links/tokens";

/** The toast every surface shows when it completes a task, with the Undo that takes it back. */
export function useCompletedToast(): (title: string | null | undefined, onUndo: () => void) => void {
  const { toast } = useToast();
  return useCallback(
    (title, onUndo) => {
      const name = short(stripRefs(title ?? ""));
      toast({ message: name ? `Completed “${name}”` : "Task completed", kind: "done", actionLabel: "Undo", onAction: onUndo });
    },
    [toast],
  );
}
