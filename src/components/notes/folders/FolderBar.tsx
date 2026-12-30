"use client";

import { useState, type ReactNode } from "react";
import { ChevronRight, FolderPlus, FolderX, Pencil } from "lucide-react";

import type { useFolders } from "@/hooks/use-folders";
import { folderPath, MAX_FOLDER_LEVELS, type FolderNode } from "@/lib/notes/folder-tree";
import { cn } from "@/lib/shared/utils";

import { dragProps, useFolderDrop } from "./folder-drag";
import { FolderEditor, type FolderEditorTarget } from "./FolderEditor";
import { FolderMark } from "./FolderPicker";

/** Where the list is: a folder's id, the notes in none, or everything. */
export type FolderPlace = string | "unfiled" | null;

const CHIP =
  "relative flex h-[38px] max-w-64 shrink-0 items-center gap-2 rounded-full bg-secondary pr-3.5 pl-3 text-sm font-semibold outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-sm:after:absolute max-sm:after:inset-x-0 max-sm:after:-inset-y-[3px] sm:h-[34px]";
const OVER = "bg-app-tint text-app";

/** Over the list of notes: the way back up from the open folder, and the folders in it. */
export function FolderBar({ folders: { tree, unfiled }, place, onOpen }: { folders: Pick<ReturnType<typeof useFolders>, "tree" | "unfiled">; place: FolderPlace; onOpen: (place: FolderPlace) => void }) {
  const [editing, setEditing] = useState<FolderEditorTarget | null>(null);
  const path = folderPath(tree, place);
  const open = path.at(-1) ?? null;
  const inside = open ? open.children : place === null ? tree : [];

  return (
    <div className="mb-3 space-y-2" data-folder-bar>
      {place !== null ? (
        <nav aria-label="Folder" className="flex flex-wrap items-center text-sm text-muted-foreground">
          <Step folderId={null} onOpen={() => onOpen(null)}>All notes</Step>
          {path.slice(0, -1).map((folder) => (
            <span key={folder.id} className="flex min-w-0 items-center">
              <Divider />
              <Step folderId={folder.id} onOpen={() => onOpen(folder.id)}>{folder.name}</Step>
            </span>
          ))}
          <div className="flex min-w-0 items-center">
            <Divider />
            <h2 aria-current="page" className="min-w-0 truncate font-heading text-lg font-bold text-foreground">{open?.name ?? "No folder"}</h2>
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
          </div>
        </nav>
      ) : null}

      {place !== "unfiled" ? (
        <div role="group" aria-label="Folders" className="flex items-center gap-2 max-sm:-mx-4 max-sm:overflow-x-auto max-sm:px-4 max-sm:[scrollbar-width:none] max-sm:[touch-action:pan-x_pan-y] sm:flex-wrap max-sm:[&::-webkit-scrollbar]:hidden">
          {inside.map((folder) => <FolderChip key={folder.id} folder={folder} onOpen={() => onOpen(folder.id)} />)}
          {place === null && tree.length > 0 && unfiled > 0 ? (
            <button type="button" onClick={() => onOpen("unfiled")} className={cn(CHIP, "bg-transparent text-muted-foreground")}>
              <FolderX className="size-[17px]" aria-hidden />
              No folder
              <span className="font-medium tabular-nums opacity-75">{unfiled}</span>
            </button>
          ) : null}
          {path.length >= MAX_FOLDER_LEVELS ? (
            <p className="px-1 text-[13px] text-muted-foreground">Folders can go {MAX_FOLDER_LEVELS} levels deep, so this one can&apos;t hold another.</p>
          ) : (
            <button
              type="button"
              aria-label="New folder"
              title="New folder"
              onClick={() => setEditing({ parentId: open?.id ?? null })}
              className={cn(
                "flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full text-sm font-medium text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:h-[34px] sm:min-w-9",
                inside.length === 0 && "-ml-3 px-3",
              )}
            >
              <FolderPlus className="size-[17px]" aria-hidden />
              {inside.length === 0 ? "New folder" : null}
            </button>
          )}
        </div>
      ) : null}

      {/* Its own folder deleted, the list goes up to where that one was. */}
      <FolderEditor target={editing} onClose={() => setEditing(null)} onDeleted={(parentId) => onOpen(parentId)} />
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

function Step({ folderId, onOpen, children }: { folderId: string | null; onOpen: () => void; children: ReactNode }) {
  const { isOver, dropProps } = useFolderDrop(folderId);
  return (
    <button
      type="button"
      onClick={onOpen}
      {...dropProps}
      className={cn("h-11 max-w-44 truncate rounded-md outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:h-9", isOver && "text-app")}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <ChevronRight aria-hidden className="mx-1.5 size-3.5 shrink-0 text-muted-foreground/60" />;
}
