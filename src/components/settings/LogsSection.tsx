"use client";

import { useState, useSyncExternalStore } from "react";
import { FileText, Logs } from "lucide-react";

import { LogViewerDialog } from "@/components/LogViewerDialog";
import { Switch } from "@/components/ui/switch";
import { isLogViewerEnabled, setLogViewerEnabled, subscribeToLogs } from "@/lib/shared/logger";

import { ROW, RowAction, Rows, RowText, SettingsSection } from "./rows";

/** Off unless asked for: what Dash did, for when something goes wrong. */
export function LogsSection() {
  const on = useSyncExternalStore(subscribeToLogs, isLogViewerEnabled, () => false);
  const [open, setOpen] = useState(false);

  return (
    <SettingsSection title="Logs">
      <Rows>
        <div className={ROW}>
          <RowText icon={Logs} label="Keep logs" hint="Kept on this device until Dash closes." />
          <Switch aria-label="Keep logs" checked={on} onCheckedChange={setLogViewerEnabled} />
        </div>
        {on ? <RowAction icon={FileText} label="View logs" onClick={() => setOpen(true)} /> : null}
      </Rows>
      {open ? <LogViewerDialog open onOpenChange={setOpen} /> : null}
    </SettingsSection>
  );
}
