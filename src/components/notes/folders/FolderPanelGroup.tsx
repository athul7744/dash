"use client";

import { useId, useMemo, type ReactNode } from "react";
import { ChevronRight, FolderTree, FolderX } from "lucide-react";

import type { PageLink } from "@/components/notes/page/types";
import type { FolderNode } from "@/lib/notes/folder-tree";
import { cn } from "@/lib/shared/utils";

import { dragProps, useFolderDrop } from "./folder-drag";
import type { FolderPlace } from "./FolderBar";
import { FolderMark } from "./FolderPicker";

/** Past this many notes, the folder's own list is the better place. */
const PAGES_PER_FOLDER = 12;

const ROW = "flex h-11 w-full items-center gap-2 rounded-xl px-2.5 text-left text-[15px] font-medium outline-none transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:text-sm";

export type FolderPage = PageLink & { folderId: string | null; updatedAt?: string | null };

type Shared = {
  pagesByFolder: ReadonlyMap<string, FolderPage[]>;
  openKeys: ReadonlySet<string>;
  onToggle: (folderId: string) => void;
  onOpen: (place: FolderPlace) => void;
  renderPage: (page: PageLink) => ReactNode;
};

/** Each folder's notes by its id, and the ones in none under "unfiled". */
export function groupByFolder(pages: readonly FolderPage[]) {
  const groups = new Map<string, FolderPage[]>();
  for (const page of pages) {
    const key = page.folderId ?? "unfiled";
    const group = groups.get(key);
    if (group) group.push(page);
    else groups.set(key, [page]);
  }
  return groups;
}

/** The folders in the pages panel, each opening on what it holds. */
export function FolderPanelGroup({ tree, unfiled, pages, ...shared }: Omit<Shared, "pagesByFolder"> & { tree: FolderNode[]; unfiled: number; pages: FolderPage[] }) {
  const pagesByFolder = useMemo(() => groupByFolder(pages), [pages]);

  if (tree.length === 0) return <p className="px-2.5 py-2 text-sm text-muted-foreground">No folders yet.</p>;
  return (
    <>
      {tree.map((folder) => <FolderRow key={folder.id} folder={folder} pagesByFolder={pagesByFolder} {...shared} />)}
      {unfiled > 0 ? (
        <button type="button" onClick={() => shared.onOpen("unfiled")} className={ROW}>
          <FolderX className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 flex-1 truncate">No folder</span>
          <span className="text-[13px] text-muted-foreground tabular-nums">{unfiled}</span>
        </button>
      ) : null}
      <button type="button" onClick={() => shared.onOpen("all")} className={cn(ROW, "font-semibold text-app hover:bg-transparent hover:underline")}>
        <FolderTree className="size-[18px] shrink-0" aria-hidden />
        All folders
      </button>
    </>
  );
}

function FolderRow({ folder, ...shared }: Shared & { folder: FolderNode }) {
  const contentId = useId();
  const isOpen = shared.openKeys.has(folder.id);
  const { isOver, dropProps } = useFolderDrop(folder.id);
  return (
    <div>
      <button
        type="button"
        onClick={() => shared.onToggle(folder.id)}
        aria-expanded={isOpen}
        aria-controls={contentId}
        {...dragProps("folder", folder.id)}
        {...dropProps}
        className={cn(ROW, isOver && "bg-app-tint")}
      >
        <FolderMark color={folder.color} />
        <span className="min-w-0 flex-1 truncate">{folder.name}</span>
        <span className="text-[13px] text-muted-foreground tabular-nums">{folder.total}</span>
      </button>
      <div id={contentId} hidden={!isOpen}>
        {/* A closed folder's rows aren't built. */}
        {isOpen ? (
          <div className="pl-3.5">
            {folder.children.map((child) => <FolderRow key={child.id} folder={child} {...shared} />)}
            {(shared.pagesByFolder.get(folder.id) ?? []).slice(0, PAGES_PER_FOLDER).map(shared.renderPage)}
            <button type="button" onClick={() => shared.onOpen(folder.id)} className={cn(ROW, "gap-1.5 font-semibold text-app hover:bg-transparent hover:underline")}>
              <span className="truncate">Open {folder.name}</span>
              <ChevronRight className="size-[15px] shrink-0" aria-hidden />
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
