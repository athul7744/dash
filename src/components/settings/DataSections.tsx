"use client";

import { useState } from "react";
import { useQuery } from "@powersync/react";
import { DatabaseZap, Download, Eraser, Layers, Shapes, Undo2 } from "lucide-react";

import { ResetLocalDataDialog } from "@/components/ResetLocalDataDialog";
import { useToast } from "@/components/toast/ToastProvider";
import { useStarters } from "@/hooks/use-starters";
import { LAST_IMPORT_BATCH_QUERY, toImportBatchSummary, undoImportBatch, type LastImportBatchRow } from "@/lib/notes/import/undo-import";
import { logger } from "@/lib/shared/logger";
import { addExamples } from "@/lib/shared/starter-set";
import { formatRelativeTime } from "@/lib/shared/utils";
import { addStarters } from "@/lib/tracker/starters";

import { RemoveStartersDialog, useStarterSet } from "./RemoveStarters";
import { RowAction, Rows, SettingsSection } from "./rows";

/** What Dash can add to your data, bring in, and take out again. */
export function DataSections({ onClose, onImportLogseq }: { onClose: () => void; onImportLogseq?: () => void }) {
  const [showReset, setShowReset] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [adding, setAdding] = useState(false);
  const { toast } = useToast();
  const starters = useStarters();
  const { examples, removable } = useStarterSet();
  const [removing, setRemoving] = useState(false);
  const noStartersLeft = starters.missing.activities.length + starters.missing.moods.length === 0;

  const addExampleItems = async () => {
    setAdding(true);
    try {
      await addExamples();
      toast({ message: "Added examples to each app." });
    } catch (error) {
      logger.error("Adding examples failed:", error);
      toast({ kind: "failed", message: "Couldn't add all of them." });
    } finally {
      setAdding(false);
    }
  };

  const addStarterSet = async () => {
    setAdding(true);
    try {
      const added = await addStarters();
      const parts = [
        added.activities ? `${added.activities} ${added.activities === 1 ? "activity" : "activities"}` : "",
        added.moods ? `${added.moods} ${added.moods === 1 ? "mood" : "moods"}` : "",
      ].filter(Boolean);
      toast({ message: parts.length ? `Added ${parts.join(" and ")}.` : "You have all of them." });
    } catch (error) {
      logger.error("Adding starters failed:", error);
      toast({ kind: "failed", message: "Couldn't add them. Nothing changed." });
    } finally {
      setAdding(false);
    }
  };

  // Mounted only while Settings is open, so this doesn't run app-wide.
  const { data: batchRows = [] } = useQuery<LastImportBatchRow>(LAST_IMPORT_BATCH_QUERY);
  const lastImport = toImportBatchSummary(batchRows[0]);

  const undoLastImport = async () => {
    if (!lastImport || undoing) return;
    setUndoing(true);
    try {
      await undoImportBatch(lastImport.batchId);
    } finally {
      setUndoing(false);
    }
  };

  return (
    <>
      <SettingsSection title="Starter set">
        <Rows>
          <RowAction
            icon={Shapes}
            busy={adding}
            disabled={!starters.ready || noStartersLeft}
            label="Add activities and moods"
            hint={!starters.ready ? "Available after the first sync." : noStartersLeft ? "You have all of them." : "Adds only the ones you don't have."}
            onClick={() => void addStarterSet()}
          />
          <RowAction
            icon={Layers}
            busy={adding}
            disabled={!starters.ready || examples > 0}
            label="Add examples"
            hint={!starters.ready ? "Available after the first sync." : examples > 0 ? "You have them." : "Tasks, a note, bookmarks, quotes and an event."}
            onClick={() => void addExampleItems()}
          />
          {removable > 0 ? <RowAction icon={Eraser} danger label="Remove the starter set" hint="Every example, and the starters you haven't used." onClick={() => setRemoving(true)} /> : null}
        </Rows>
      </SettingsSection>
      {onImportLogseq || lastImport ? (
        <SettingsSection title="Import">
          <Rows>
            {onImportLogseq ? (
              <RowAction
                icon={Download}
                label="Import from Logseq"
                onClick={() => {
                  // Settings gets out of the way: the importer is a dialog of its own, mounted
                  // a level up so closing this one can't unmount it mid-import.
                  onClose();
                  onImportLogseq();
                }}
              />
            ) : null}
            {lastImport ? (
              <RowAction
                icon={Undo2}
                busy={undoing}
                label={undoing ? "Undoing…" : "Undo last import"}
                hint={`${lastImport.pageCount} ${lastImport.pageCount === 1 ? "note or day" : "notes and days"}${
                  lastImport.importedAt ? `, ${formatRelativeTime(new Date(lastImport.importedAt))}` : ""
                }. Notes go to the Trash.`}
                title="Notes go to the Trash, where any can be restored. Journal days lose only what the import added."
                onClick={() => void undoLastImport()}
              />
            ) : null}
          </Rows>
        </SettingsSection>
      ) : null}
      {/* Last, red, and labelled with what it costs: everything above can be undone or done
          again, and this throws away anything not yet synced. */}
      <SettingsSection title="This device">
        <Rows>
          <RowAction
            icon={DatabaseZap}
            danger
            label="Reset local data"
            hint="Deletes this device's copy and downloads everything again. Unsynced changes are lost."
            onClick={() => setShowReset(true)}
          />
        </Rows>
      </SettingsSection>
      <RemoveStartersDialog open={removing} onOpenChange={setRemoving} />
      <ResetLocalDataDialog open={showReset} onOpenChange={setShowReset} onConfirmed={onClose} />
    </>
  );
}
