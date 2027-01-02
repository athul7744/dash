"use client";

import { useState } from "react";
import { ChevronDown, Folder, FolderInput } from "lucide-react";

import { FormHead } from "@/components/shell/FormHead";
import { useToast } from "@/components/toast/ToastProvider";
import { Button } from "@/components/ui/button";
import { ColorSwatches } from "@/components/ui/color-swatches";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { FORM_HEADLINE, FORM_ICON, FORM_ROW, FORM_TITLE, SHEET_DELETE, SHEET_SUBMIT } from "@/components/ui/form-rows";
import { FolderSelector } from "@/components/notes/folders/FolderPicker";
import { useFolders } from "@/hooks/use-folders";
import { folderPath } from "@/lib/notes/folder-tree";
import { createFolder, deleteFolder, FOLDER_NAME_MAX, folderProblem, moveItems, restoreDeletedFolder, updateFolder } from "@/lib/notes/folders";
import { haptic } from "@/lib/shared/haptics";
import { cn } from "@/lib/shared/utils";
import { getTagDotClass, TAG_COLORS } from "@/lib/tasks/colors";

/** What the editor is open on: a folder there is, or a new one inside `parentId`. */
export type FolderEditorTarget = { id: string } | { parentId: string | null };

/**
 * The sheet that adds a folder or changes one, saving the way the tag editor does:
 * a new one by its button, an existing one as you go. Deleting asks nothing, since
 * it deletes no note and Undo puts the folder back.
 */
export function FolderEditor({ target, onClose, onDeleted }: { target: FolderEditorTarget | null; onClose: () => void; onDeleted?: (parentId: string | null) => void }) {
  // What the sheet shows outlives `target` until it has slid away.
  const [shown, setShown] = useState(target);
  if (target && target !== shown) setShown(target);
  if (!shown) return null;
  return (
    <Editor
      key={"id" in shown ? shown.id : "new"}
      target={shown}
      open={target !== null}
      onClose={onClose}
      onClosed={() => setShown(null)}
      onDeleted={onDeleted}
    />
  );
}

function Editor({
  target,
  open,
  onClose,
  onClosed,
  onDeleted,
}: {
  target: FolderEditorTarget;
  open: boolean;
  onClose: () => void;
  onClosed: () => void;
  onDeleted?: (parentId: string | null) => void;
}) {
  const { toast } = useToast();
  const { rows, tree } = useFolders();
  const folder = "id" in target ? (rows.find((row) => row.id === target.id) ?? null) : null;
  const isNew = !("id" in target);
  const [name, setName] = useState(folder?.name ?? "");
  const [color, setColor] = useState<string>(() => folder?.color ?? TAG_COLORS[rows.length % TAG_COLORS.length]);
  const [newParentId, setNewParentId] = useState(isNew ? target.parentId : null);
  const [busy, setBusy] = useState(false);

  const trimmed = name.trim();
  const parentId = folder ? folder.parent_id : newParentId;
  const parent = folderPath(tree, parentId).map((step) => step.name).join(" › ");
  const failed = (error: unknown) => toast({ message: folderProblem(error, "Couldn't save the folder"), kind: "failed" });

  const commitName = () => {
    if (!folder) return;
    if (!trimmed) setName(folder.name ?? "");
    else if (trimmed !== folder.name) void updateFolder(folder.id, { name: trimmed }).catch(failed);
  };

  // Escape and a press outside close the sheet without the field losing focus first.
  const close = () => {
    commitName();
    onClose();
  };

  const add = async () => {
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      await createFolder({ name: trimmed, color, parentId });
      setName("");
      onClose();
    } catch (error) {
      failed(error);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!folder || busy) return;
    setBusy(true);
    try {
      const deleted = await deleteFolder(folder.id);
      onClose();
      onDeleted?.(folder.parent_id);
      if (!deleted) return;
      haptic("undoable");
      toast({
        message: `Deleted “${folder.name}”. Its notes are kept.`,
        actionLabel: "Undo",
        onAction: () => void restoreDeletedFolder(deleted).catch(() => toast({ message: "Couldn't bring the folder back", kind: "failed" })),
      });
    } catch {
      toast({ message: "Couldn't delete the folder", kind: "failed" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => { if (!next) close(); }}
      onOpenChangeComplete={(next) => { if (!next) onClosed(); }}
    >
      <DialogContent data-app="notes" className="sm:max-w-md">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (isNew) void add();
            else close();
          }}
        >
          <FormHead mark={Folder} tint={getTagDotClass(color)} title={<DialogTitle className={FORM_TITLE}>{isNew ? "New folder" : "Edit folder"}</DialogTitle>}>
            <input
              autoFocus={isNew}
              aria-label="Name"
              placeholder="Name it"
              value={name}
              maxLength={FOLDER_NAME_MAX}
              onChange={(event) => setName(event.target.value)}
              onBlur={commitName}
              className={FORM_HEADLINE}
            />
          </FormHead>
          <ColorSwatches
            size="lg"
            className="-mx-1.5"
            colors={TAG_COLORS}
            value={color}
            onChange={(next) => {
              setColor(next);
              if (folder) void updateFolder(folder.id, { color: next }).catch(failed);
            }}
            getDotClass={getTagDotClass}
            itemTypeLabel="folder"
          />
          <ParentRow
            parent={parent}
            value={parentId}
            movingIds={folder ? [folder.id] : undefined}
            onPick={(next) => {
              if (folder) void moveItems({ folderIds: [folder.id], pageIds: [] }, next).catch(failed);
              else setNewParentId(next);
            }}
          />
          <div className="mt-1 flex gap-2.5">
            {folder ? (
              <Button type="button" variant="destructive" disabled={busy} onClick={() => void remove()} className={SHEET_DELETE}>
                Delete
              </Button>
            ) : null}
            <Button type="submit" disabled={busy || (isNew && !trimmed)} className={cn(SHEET_SUBMIT, "flex-1")}>
              {isNew ? "Add folder" : "Done"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ParentRow({ parent, value, movingIds, onPick }: { parent: string; value: string | null; movingIds?: string[]; onPick: (parentId: string | null) => void }) {
  return (
    <div className={FORM_ROW}>
      <FolderInput className={FORM_ICON} aria-hidden />
      <span className="flex-1">Inside</span>
      <FolderSelector
        title="Put it inside"
        noneLabel="Top level"
        allowCreate={false}
        forFolder
        align="end"
        value={value}
        movingIds={movingIds}
        onPick={onPick}
        triggerProps={{ type: "button", className: "flex h-11 min-w-0 items-center gap-1.5 rounded-full bg-muted px-4 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8 sm:px-3" }}
      >
        <span className="max-w-48 truncate">{parent || "Top level"}</span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </FolderSelector>
    </div>
  );
}
