"use client";

import { useState } from "react";

import { TagPill } from "@/components/tags/TagPill";
import { useToast } from "@/components/toast/ToastProvider";
import { Button } from "@/components/ui/button";
import { ColorSwatches } from "@/components/ui/color-swatches";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAllTags, type TagRow } from "@/hooks/use-tags";
import { haptic } from "@/lib/shared/haptics";
import { deleteTag, recolorTag, renameTag, restoreDeletedTag, TAG_NAME_MAX } from "@/lib/tags/manage-tags";
import { getTagDotClass, TAG_COLORS } from "@/lib/tasks/colors";
import { createTag } from "@/lib/tasks/tags";

/** What the editor is open on: an existing tag, or a new one. */
export type TagEditorTarget = TagRow | "new";

/**
 * The sheet that adds a tag or changes one.
 *
 * A new tag is written by its button. An existing one saves as you go: a color
 * when picked, a name when you leave the field or close the sheet, and an emptied
 * name goes back to what it was. Deleting asks nothing, because Undo puts the tag
 * back on everything it was on.
 */
export function TagEditor({
  target,
  onClose,
  onDeleted,
}: {
  target: TagEditorTarget | null;
  onClose: () => void;
  onDeleted?: (id: string) => void;
}) {
  // What the sheet shows outlives `target` until it has slid away.
  const [shown, setShown] = useState(target);
  if (target && target !== shown) setShown(target);
  if (!shown) return null;

  return (
    <Editor
      // Keyed, so the draft is never one tag's while the sheet shows another's.
      key={shown === "new" ? "new" : shown.id}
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
  target: TagEditorTarget;
  open: boolean;
  onClose: () => void;
  onClosed: () => void;
  onDeleted?: (id: string) => void;
}) {
  const { toast } = useToast();
  const { tags } = useAllTags();
  // The row as it is, not as it was when the sheet opened: an emptied name goes
  // back to the one last saved.
  const tag = target === "new" ? null : (tags.find((candidate) => candidate.id === target.id) ?? target);
  const [name, setName] = useState(tag?.name ?? "");
  const [color, setColor] = useState<string>(() => tag?.color ?? TAG_COLORS[Math.floor(Math.random() * TAG_COLORS.length)]);
  const [busy, setBusy] = useState(false);

  const trimmed = name.trim();
  const twin = trimmed !== "" && tags.some((other) => other.id !== tag?.id && (other.name ?? "").trim().toLowerCase() === trimmed.toLowerCase());

  const failed = () => toast({ message: "Couldn't save the tag", kind: "failed" });

  const commitName = () => {
    if (!tag) return;
    if (!trimmed) setName(tag.name ?? "");
    else if (trimmed !== tag.name) void renameTag(tag.id, trimmed).catch(failed);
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
      await createTag(trimmed, color);
      toast({ message: `Added “${trimmed}”` });
      setName("");
      onClose();
    } catch {
      failed();
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!tag || busy) return;
    setBusy(true);
    try {
      const deleted = await deleteTag(tag.id);
      onClose();
      onDeleted?.(tag.id);
      if (!deleted) return;
      haptic("undoable");
      toast({
        message: `Deleted “${tag.name}”`,
        actionLabel: "Undo",
        onAction: () => void restoreDeletedTag(deleted).catch(() => toast({ message: "Couldn't bring the tag back", kind: "failed" })),
      });
    } catch {
      toast({ message: "Couldn't delete the tag", kind: "failed" });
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{tag ? "Edit tag" : "New tag"}</DialogTitle>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (tag) close();
            else void add();
          }}
        >
          <div>
            <div className="flex items-center gap-3">
              <Input
                aria-label="Name"
                aria-describedby={twin ? "tag-twin" : undefined}
                placeholder="Name"
                value={name}
                maxLength={TAG_NAME_MAX}
                onChange={(event) => setName(event.target.value)}
                onBlur={commitName}
                className="flex-1"
              />
              {trimmed ? <TagPill tag={{ id: tag?.id ?? "new", name: trimmed, color }} size="md" className="max-w-[45%] shrink" /> : null}
            </div>
            {twin ? <p id="tag-twin" className="mt-2 px-1 text-[13px] text-muted-foreground">You already have a tag with this name.</p> : null}
          </div>
          <ColorSwatches
            size="lg"
            className="-mx-1.5"
            colors={TAG_COLORS}
            value={color}
            onChange={(next) => {
              setColor(next);
              if (tag) void recolorTag(tag.id, next).catch(failed);
            }}
            getDotClass={getTagDotClass}
            itemTypeLabel="tag"
          />
          <div className="mt-1 flex gap-2.5">
            {tag ? (
              <Button type="button" variant="destructive" disabled={busy} onClick={() => void remove()} className="h-[50px] px-5 font-heading text-base font-bold sm:h-10 sm:text-sm">
                Delete
              </Button>
            ) : null}
            <Button type="submit" disabled={busy || (!tag && !trimmed)} className="h-[50px] flex-1 bg-foreground font-heading text-base font-bold text-background hover:bg-foreground/85 sm:h-10 sm:text-sm">
              {tag ? "Done" : "Add tag"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
