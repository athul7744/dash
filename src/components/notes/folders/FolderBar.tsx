"use client";

import { useState } from "react";
import { FolderX, Pencil } from "lucide-react";

import { PathLine, PathStep } from "@/components/notes/PathLine";
import type { useFolders } from "@/hooks/use-folders";
import { folderPath, type FolderNode } from "@/lib/notes/folder-tree";
import { cn } from "@/lib/shared/utils";

import { dragProps, useFolderDrop } from "./folder-drag";
import { FolderEditor, type FolderEditorTarget } from "./FolderEditor";
import { FolderMark } from "./FolderPicker";

/** What the list screen shows: All notes (null), All folders (`all`), or in there a folder's id or the notes in none. */
export type FolderPlace = string | "all" | "unfiled" | null;

/** The list screen's two views, side by side: neither is inside the other. */
export function NotesViews({ place, onOpen }: { place: FolderPlace; onOpen: (place: FolderPlace) => void }) {
  return (
    <div role="group" aria-label="View" className="flex shrink-0 items-center gap-3.5 sm:gap-5">
      {([["All notes", null], ["All folders", "all"]] as const).map(([label, view]) => {
        const isCurrent = (place === null) === (view === null);
        return (
          <button
            key={label}
            type="button"
            aria-pressed={isCurrent}
            onClick={() => onOpen(view)}
            className={cn("h-11 rounded-md font-heading text-[17px] font-bold whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:text-lg", isCurrent ? "text-foreground" : "text-muted-foreground/80 hover:text-foreground")}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

const CHIP =
  "relative flex h-[38px] max-w-64 shrink-0 items-center gap-2 rounded-full bg-secondary pr-3.5 pl-3 text-sm font-semibold outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-sm:after:absolute max-sm:after:inset-x-0 max-sm:after:-inset-y-[3px] sm:h-[34px]";
const OVER = "bg-app-tint text-app";

/** Over All notes: a way to each top folder, which opens in All folders. */
export function FolderBar({ folders: { tree, unfiled }, onOpen }: { folders: Pick<ReturnType<typeof useFolders>, "tree" | "unfiled">; onOpen: (place: FolderPlace) => void }) {
  if (tree.length === 0) return null;
  return (
    <div role="group" aria-label="Folders" className="flex items-center gap-2 max-sm:-mx-4 max-sm:overflow-x-auto max-sm:px-4 max-sm:[scrollbar-width:none] max-sm:[touch-action:pan-x_pan-y] sm:flex-wrap max-sm:[&::-webkit-scrollbar]:hidden">
      {tree.map((folder) => <FolderChip key={folder.id} folder={folder} onOpen={() => onOpen(folder.id)} />)}
      {unfiled > 0 ? (
        <button type="button" onClick={() => onOpen("unfiled")} className={cn(CHIP, "bg-transparent text-muted-foreground")}>
          <FolderX className="size-[17px]" aria-hidden />
          No folder
          <span className="font-medium tabular-nums opacity-75">{unfiled}</span>
        </button>
      ) : null}
    </div>
  );
}

/** In All folders, the way down to the open folder and back up. */
export function FolderPath({ tree, place, onOpen }: { tree: FolderNode[]; place: string; onOpen: (place: FolderPlace) => void }) {
  const [editing, setEditing] = useState<FolderEditorTarget | null>(null);
  const path = folderPath(tree, place);
  const open = path.at(-1);
  return (
    <div className="flex items-center text-muted-foreground">
      <PathLine
        label="Path to this folder"
        steps={[
          <Step key="all" folderId={null} onOpen={() => onOpen("all")}>All folders</Step>,
          ...path.slice(0, -1).map((folder) => <Step key={folder.id} folderId={folder.id} onOpen={() => onOpen(folder.id)}>{folder.name}</Step>),
        ]}
        current={open?.name ?? "No folder"}
      />
        {open ? (
          <button
            type="button"
            aria-label={`Edit ${open.name}`}
            title="Edit folder"
            onClick={() => setEditing({ id: open.id })}
            className="ml-1 grid size-11 shrink-0 place-items-center rounded-full outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:size-9"
          >
            <Pencil className="size-4" aria-hidden />
          </button>
        ) : null}
      {/* Its own folder deleted, the screen goes up to where that one was. */}
      <FolderEditor target={editing} onClose={() => setEditing(null)} onDeleted={(parentId) => onOpen(parentId ?? "all")} />
    </div>
  );
}

function FolderChip({ folder, onOpen }: { folder: FolderNode; onOpen: () => void }) {
  const { isOver, dropProps } = useFolderDrop(folder.id);
  return (
    <button type="button" onClick={onOpen} {...dragProps("folder", folder.id)} {...dropProps} className={cn(CHIP, isOver && OVER)}>
      <FolderMark color={folder.color} />
      <span className="truncate">{folder.name}</span>
      <span className="font-medium text-muted-foreground tabular-nums">{folder.total}</span>
    </button>
  );
}

function Step({ folderId, onOpen, children }: { folderId: string | null; onOpen: () => void; children: string }) {
  const { isOver, dropProps } = useFolderDrop(folderId);
  return <PathStep onClick={onOpen} {...dropProps} className={cn(isOver && "text-app")}>{children}</PathStep>;
}
