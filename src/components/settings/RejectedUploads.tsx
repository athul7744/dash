"use client";

import { useState } from "react";
import { useQuery } from "@powersync/react";
import { CloudAlert } from "lucide-react";

import { useToast } from "@/components/toast/ToastProvider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { db } from "@/lib/powersync/db";
import { dismissRejected, REJECTED_UPLOADS_QUERY, retryRejected, type RejectedUpload } from "@/lib/powersync/rejected-uploads";
import { logger } from "@/lib/shared/logger";

import { RowAction } from "./rows";

const NAMES: Record<string, string> = {
  tasks: "Task", pages: "Note", blocks: "Text in a note", tags: "Tag", entity_tags: "Tag on an item", edges: "Link", attachments: "File",
  activity_types: "Activity", moods: "Mood", daily_ratings: "Day rating", time_logs: "Logged hour", property_definitions: "Note property",
};

function nameOf(item: RejectedUpload): string {
  const data = JSON.parse(item.data) as Record<string, unknown>;
  const title = data.title ?? data.name ?? data.label ?? data.activity_name ?? data.rating_date;
  const what = NAMES[item.table_name] ?? item.table_name;
  return `${item.kind === "delete" ? "Delete: " : ""}${what}${title ? `: ${String(title)}` : ""}`;
}

/** Changes the account refused, with a way to send each again. No row while there are none. */
export function RejectedUploadsRow() {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const { data: items = [] } = useQuery<RejectedUpload>(REJECTED_UPLOADS_QUERY);
  if (items.length === 0 && !open) return null;

  const run = (action: () => Promise<void>) => {
    action().catch((error) => {
      logger.error("Handling a refused change failed:", error);
      toast({ kind: "failed", message: "That didn't work. The change is still listed." });
    });
  };

  return (
    <>
      <RowAction
        icon={CloudAlert}
        label={`${items.length} ${items.length === 1 ? "change wasn't" : "changes weren't"} accepted`}
        hint={items.length === 1 ? "Your account refused it. It is kept here." : "Your account refused them. They are kept here."}
        onClick={() => setOpen(true)}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85dvh] grid-rows-[auto_auto_minmax(0,1fr)] sm:max-w-md">
          <DialogTitle>Changes not accepted</DialogTitle>
          <DialogDescription>
            {items.length > 0 ? "Try one again after fixing its cause, such as renaming a duplicate. Discarding deletes it for good." : "Nothing left here."}
          </DialogDescription>
          <ul className="min-h-0 divide-y divide-border overflow-y-auto">
            {items.map((item) => (
              <li key={item.id} className="flex flex-col gap-2 py-3">
                <p className="truncate text-sm font-medium">{nameOf(item)}</p>
                <p className="text-[13px] break-words text-muted-foreground">{item.reason}</p>
                <div className="flex gap-2">
                  <Button size="sm" className="max-sm:h-11" onClick={() => run(() => retryRejected(db, item))}>Try again</Button>
                  <Button size="sm" className="max-sm:h-11" variant="destructive" onClick={() => run(() => dismissRejected(db, item.id))}>Discard</Button>
                </div>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
