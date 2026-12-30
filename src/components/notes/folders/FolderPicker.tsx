"use client";

import { useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { defaultFilter } from "cmdk";
import { Folder, FolderPlus, FolderX } from "lucide-react";

import { DrawnCheck } from "@/components/motion/DrawnCheck";
import { useToast } from "@/components/toast/ToastProvider";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useFolders } from "@/hooks/use-folders";
import { useMediaQuery } from "@/hooks/use-media-query";
import { fitsInside, flattenFolders, folderPath, isInside, MAX_FOLDER_LEVELS } from "@/lib/notes/folder-tree";
import { createFolder, FOLDER_NAME_MAX, folderProblem } from "@/lib/notes/folders";
import { itemColor } from "@/lib/shared/item-colors";
import { cn } from "@/lib/shared/utils";
import { TAG_COLORS } from "@/lib/tasks/colors";

/** cmdk's ids for the rows that aren't a folder; a real folder's is its uuid. */
const NONE = "no-folder";
const CREATE = "create-folder";

const byName = (_value: string, search: string, keywords?: string[]) => defaultFilter(keywords?.[0] ?? "", search);

const ITEM = "min-h-10 gap-3 rounded-xl! px-2.5 max-sm:min-h-[46px] max-sm:text-base [&>svg:last-child]:hidden";

/** The folder in its own color. */
export function FolderMark({ color, className }: { color: string; className?: string }) {
  return (
    <Folder className={cn("size-[18px] shrink-0", className)} style={{ color: `color-mix(in oklab, ${itemColor(color).hex} 72%, var(--foreground))` }} fill="currentColor" fillOpacity={0.25} aria-hidden />
  );
}

type FolderPickerProps = {
  value: string | null;
  onPick: (folderId: string | null) => void;
  /** What picking no folder is called. */
  noneLabel?: string;
  /** Picking a place for a folder, which can only go so deep. */
  forFolder?: boolean;
  /** The folder being moved, if there is one: it can't go into itself or anything inside it. */
  movingId?: string;
  /** Offer to make a folder with the name typed. */
  allowCreate?: boolean;
};

/** Every folder as a tree, to pick one. Mounted only while open, so its search starts empty. */
export function FolderPicker({ value, onPick, noneLabel = "No folder", forFolder = false, movingId, allowCreate = true }: FolderPickerProps) {
  const { rows, tree } = useFolders();
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  // Enter twice must not add two.
  const creating = useRef(false);

  const folders = useMemo(
    () => flattenFolders(tree).filter((folder) => !movingId || !isInside(rows, folder.id, movingId)),
    [tree, rows, movingId],
  );
  const name = query.trim();
  const canCreate = allowCreate && name !== "" && !folders.some((folder) => folder.name.toLowerCase() === name.toLowerCase());

  const create = async () => {
    if (!canCreate || creating.current) return;
    creating.current = true;
    try {
      onPick(await createFolder({ name, color: TAG_COLORS[rows.length % TAG_COLORS.length] }));
    } catch (error) {
      toast({ message: folderProblem(error, "Couldn't save the folder"), kind: "failed" });
    } finally {
      creating.current = false;
    }
  };

  const label = allowCreate ? "Find or add a folder" : "Find a folder";
  return (
    <Command filter={byName} defaultValue={value ?? NONE} label="Folders" className="bg-transparent p-0 [&_[data-slot=command-input-wrapper]]:p-0 max-sm:[&_[data-slot=input-group]]:h-[50px]!">
      <CommandInput aria-label={label} placeholder={label} maxLength={FOLDER_NAME_MAX} className="max-sm:text-base" value={query} onValueChange={setQuery} />
      <CommandList className="mt-2 max-h-[min(340px,45dvh)]">
        {canCreate ? null : <CommandEmpty className="text-muted-foreground">No folders found.</CommandEmpty>}
        <CommandGroup className="p-0">
          <CommandItem value={NONE} keywords={[noneLabel]} onSelect={() => onPick(null)} className={ITEM}>
            <FolderX className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
            <span className="flex-1 truncate">{noneLabel}</span>
            <DrawnCheck on={value === null} className="size-[18px]" strokeWidth={2.6} />
          </CommandItem>
          {folders.map((folder) => {
            // A name found on its own needs the folders above it to tell it from another.
            const above = folderPath(tree, folder.id).slice(0, -1).map((parent) => parent.name).join(" › ");
            const isTooDeep = forFolder && !fitsInside(rows, folder.id, movingId);
            return (
              <CommandItem key={folder.id} disabled={isTooDeep} value={folder.id} keywords={[folder.name]} onSelect={() => onPick(folder.id)} className={ITEM}>
                <span className="flex min-w-0 flex-1 items-center gap-3" style={query ? undefined : { paddingLeft: Math.min(folder.depth, 6) * 18 }}>
                  <FolderMark color={folder.color} />
                  <span className="min-w-0 truncate">{folder.name}</span>
                  {query && above ? <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{above}</span> : null}
                </span>
                {isTooDeep ? <span className="shrink-0 text-[13px] text-muted-foreground">{MAX_FOLDER_LEVELS} levels at most</span> : null}
                {folder.id === value ? <span className="sr-only">, picked</span> : null}
                <DrawnCheck on={folder.id === value} className="size-[18px]" strokeWidth={2.6} />
              </CommandItem>
            );
          })}
        </CommandGroup>
        {canCreate ? (
          <CommandGroup forceMount className="p-0">
            <CommandItem forceMount value={CREATE} onSelect={() => void create()} className={ITEM}>
              <FolderPlus className="size-[18px]" aria-hidden />
              <span className="min-w-0 truncate">Create “{name}”</span>
            </CommandItem>
          </CommandGroup>
        ) : null}
      </CommandList>
    </Command>
  );
}

/** The picker in a dialog, for a menu item that opens it. */
export function FolderPickerDialog({ open, onOpenChange, title, onPick, ...picker }: FolderPickerProps & { open: boolean; onOpenChange: (open: boolean) => void; title: string }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-3 max-sm:overflow-hidden sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <FolderPicker
          {...picker}
          onPick={(folderId) => {
            onPick(folderId);
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/** A button that opens the picker: a popover beside it on a desktop, a sheet on a phone. */
export function FolderSelector({
  title,
  onPick,
  triggerProps,
  align = "start",
  children,
  ...picker
}: FolderPickerProps & { title: string; triggerProps: ComponentProps<"button">; align?: "start" | "end"; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const isPhone = useMediaQuery("(max-width: 639px)");
  const body = (
    <FolderPicker
      {...picker}
      onPick={(folderId) => {
        onPick(folderId);
        setOpen(false);
      }}
    />
  );
  if (isPhone) {
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger {...triggerProps}>{children}</DialogTrigger>
        <DialogContent className="gap-3 max-sm:overflow-hidden">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          {body}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger {...triggerProps}>{children}</PopoverTrigger>
      <PopoverContent aria-label={title} align={align} className="w-[300px] p-2">{body}</PopoverContent>
    </Popover>
  );
}
