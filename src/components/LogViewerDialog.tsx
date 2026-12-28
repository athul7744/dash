"use client";

import { memo, useMemo, useState, useSyncExternalStore } from "react";
import { EmptyState } from "@/components/shell/EmptyState";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { getRecentLogs, LOG_LIMIT, subscribeToLogs, type LogEntry } from "@/lib/shared/logger";
import { cn } from "@/lib/shared/utils";

interface LogViewerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// Severity is encoded by a small dot + label colour — semantic, not decorative.
const levelDot: Record<LogEntry["level"], string> = {
  info: "bg-sky-500",
  warn: "bg-amber-500",
  error: "bg-rose-500",
};
const levelText: Record<LogEntry["level"], string> = {
  info: "text-sky-600 dark:text-sky-400",
  warn: "text-amber-600 dark:text-amber-400",
  error: "text-rose-600 dark:text-rose-400",
};

const LogRow = memo(function LogRow({ log }: { log: LogEntry }) {
  const timestamp = new Date(log.timestamp);

  return (
    <article className="py-3" style={{ contentVisibility: "auto", containIntrinsicSize: "72px" }}>
      <div className="flex items-center gap-2">
        <span className={cn("size-2 shrink-0 rounded-full", levelDot[log.level])} />
        <span className={cn("text-xs font-semibold capitalize", levelText[log.level])}>
          {log.level}
        </span>
        <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">
          {timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
        </span>
      </div>
      <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-words font-[family:var(--font-geist-mono)] text-xs leading-5 text-foreground">
        {log.message}
      </pre>
    </article>
  );
});

export function LogViewerDialog({ open, onOpenChange }: LogViewerDialogProps) {
  // The log buffer is an external store, so it is read as one rather than
  // mirrored into state from an effect.
  const logs = useSyncExternalStore(subscribeToLogs, getRecentLogs, getRecentLogs);

  const [copied, setCopied] = useState(false);
  const copy = async () => {
    // Oldest first, as a log is read.
    const text = [...logs].reverse().map((log) => `${log.timestamp} ${log.level} ${log.message}`).join("\n");
    await navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false));
  };

  const counts = useMemo(() => {
    return logs.reduce(
      (summary, log) => {
        summary[log.level] += 1;
        return summary;
      },
      { info: 0, warn: 0, error: 0 }
    );
  }, [logs]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-3 max-sm:h-[85dvh] max-sm:overflow-hidden sm:max-h-[min(85dvh,52rem)] sm:max-w-2xl">
        <DialogTitle>Logs</DialogTitle>
        <div className="flex items-center gap-4 text-[13px] text-muted-foreground tabular-nums">
          {(["info", "warn", "error"] as const).map((level) => (
            <span key={level} className="inline-flex items-center gap-1.5">
              <span className={cn("size-2 rounded-full", levelDot[level])} />
              {counts[level]} {level}
            </span>
          ))}
          <span className="ml-auto">{logs.length} of {LOG_LIMIT}</span>
        </div>

        <div className="min-h-0 overflow-y-auto overscroll-contain">
          {logs.length === 0 ? (
            <EmptyState className="min-h-64">Nothing logged in this session.</EmptyState>
          ) : (
            <div className="divide-y divide-border">
              {logs.map((log) => (
                <LogRow key={log.id} log={log} />
              ))}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" disabled={logs.length === 0} onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</Button>
          <DialogClose render={<Button variant="outline" />}>Close</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
