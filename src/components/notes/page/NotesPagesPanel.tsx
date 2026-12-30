"use client";

import { useId, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Folder, History, Plus, Search, Star, Tags, type LucideIcon } from "lucide-react";

import { LockMark } from "@/components/notes/locked/LockMark";
import type { FolderPlace } from "@/components/notes/folders/FolderBar";
import { dragProps } from "@/components/notes/folders/folder-drag";
import { FolderPanelGroup, type FolderPage } from "@/components/notes/folders/FolderPanelGroup";
import { NotesPagesPanelSkeleton } from "@/components/notes/NotesPageSkeleton";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import type { FolderNode } from "@/lib/notes/folder-tree";
import { cn } from "@/lib/shared/utils";
import { tagHref } from "@/lib/tags/tagged-items";
import { getTagDotClass } from "@/lib/tasks/colors";

import type { PageLink, TagDirectoryEntry } from "./types";
import type { PagesSection } from "./useNotesLayoutState";
import { PageIcon, selectPageOnClick } from "./ui";

/** A tag can hold hundreds of pages; past this many, its own page is the better list. */
const PAGES_PER_TAG = 12;

const ICON_BUTTON =
  "grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:size-10";

type NotesPagesPanelProps = {
  isLoading: boolean;
  hasPages: boolean;
  favoritePages: PageLink[];
  recentPages: PageLink[];
  folderTree: FolderNode[];
  unfiledCount: number;
  /** Every page, with the folder it is in. */
  folderPages: FolderPage[];
  tagDirectory: TagDirectoryEntry[];
  /** The tags and folders that are open, by id. */
  openTagKeys: ReadonlySet<string>;
  sectionOpen: Record<PagesSection, boolean>;
  selectedPageId: string | null;
  areAllSectionsOpen: boolean;
  onToggleAllSections: () => void;
  onToggleSection: (section: PagesSection) => void;
  onToggleTag: (key: string) => void;
  onSelectPage: (pageId: string) => void;
  onOpenFolder: (place: FolderPlace) => void;
  onSearch: () => void;
};

/** Every way to another page: search, favorites, what was open lately, folders and tags. */
export function NotesPagesPanel({
  isLoading,
  hasPages,
  favoritePages,
  recentPages,
  folderTree,
  unfiledCount,
  folderPages,
  tagDirectory,
  openTagKeys,
  sectionOpen,
  selectedPageId,
  areAllSectionsOpen,
  onToggleAllSections,
  onToggleSection,
  onToggleTag,
  onSelectPage,
  onOpenFolder,
  onSearch,
}: NotesPagesPanelProps) {
  const FoldIcon = areAllSectionsOpen ? ChevronsDownUp : ChevronsUpDown;
  const foldLabel = areAllSectionsOpen ? "Collapse all" : "Expand all";
  const row = (page: PageLink) => (
    <PageRow key={page.id} page={page} isCurrent={page.id === selectedPageId} onSelectPage={onSelectPage} />
  );

  return (
    <div>
      <div className="mb-2 flex items-center gap-1">
        <button
          type="button"
          onClick={onSearch}
          className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-input bg-field px-4 text-[15px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:h-10 sm:text-sm"
        >
          <Search className="size-[17px] shrink-0" aria-hidden />
          <span className="truncate">Search or create</span>
        </button>
        <button type="button" onClick={onToggleAllSections} aria-label={foldLabel} title={foldLabel} className={ICON_BUTTON}>
          <FoldIcon className="size-[18px]" aria-hidden />
        </button>
      </div>

      {isLoading ? (
        <NotesPagesPanelSkeleton />
      ) : !hasPages ? (
        <p className="px-2.5 py-4 font-serif text-[15px] text-muted-foreground">No notes yet. Create one to start writing.</p>
      ) : (
        <>
          <Group title="Favorites" icon={Star} iconClassName="text-app" isOpen={sectionOpen.favorites} onToggle={() => onToggleSection("favorites")}>
            {favoritePages.length === 0 ? <Nothing>No favorites yet.</Nothing> : favoritePages.map(row)}
          </Group>
          <Group title="Recently opened" icon={History} isOpen={sectionOpen.recent} onToggle={() => onToggleSection("recent")}>
            {recentPages.length === 0 ? <Nothing>Nothing opened yet.</Nothing> : recentPages.map(row)}
          </Group>
          <Group title="Folders" icon={Folder} isOpen={sectionOpen.folders} onToggle={() => onToggleSection("folders")}>
            <FolderPanelGroup tree={folderTree} unfiled={unfiledCount} pages={folderPages} openKeys={openTagKeys} onToggle={onToggleTag} onOpen={onOpenFolder} renderPage={row} />
          </Group>
          <Group title="Tags" icon={Tags} isOpen={sectionOpen.tags} onToggle={() => onToggleSection("tags")}>
            {tagDirectory.length === 0 ? (
              <Nothing>No tags yet.</Nothing>
            ) : (
              tagDirectory.map((tag) => (
                <TagGroup key={tag.id} tag={tag} isOpen={openTagKeys.has(tag.id)} onToggle={() => onToggleTag(tag.id)}>
                  {tag.pages.slice(0, PAGES_PER_TAG).map(row)}
                </TagGroup>
              ))
            )}
          </Group>
        </>
      )}
    </div>
  );
}

function Nothing({ children }: { children: ReactNode }) {
  return <p className="px-2.5 py-2 text-sm text-muted-foreground">{children}</p>;
}

function Group({
  title,
  icon: Icon,
  iconClassName = "text-muted-foreground",
  isOpen,
  onToggle,
  children,
}: {
  title: string;
  icon: LucideIcon;
  iconClassName?: string;
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const contentId = useId();
  return (
    <section>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={contentId}
        className="flex h-11 w-full items-center gap-2 rounded-xl px-2.5 text-left font-heading text-base font-bold outline-none transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon className={cn("size-4 shrink-0", iconClassName)} aria-hidden />
        <span className="flex-1 truncate">{title}</span>
        <ChevronDown className={cn("size-[15px] shrink-0 text-muted-foreground transition-transform", !isOpen && "-rotate-90")} aria-hidden />
      </button>
      <div id={contentId} hidden={!isOpen}>
        {children}
      </div>
    </section>
  );
}

function TagGroup({ tag, isOpen, onToggle, children }: { tag: TagDirectoryEntry; isOpen: boolean; onToggle: () => void; children: ReactNode }) {
  const contentId = useId();
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={contentId}
        className="flex h-11 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-[15px] font-medium outline-none transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:text-sm"
      >
        <span className="grid w-[22px] shrink-0 place-items-center">
          <span className={cn("size-[11px] rounded-full", getTagDotClass(tag.color))} />
        </span>
        <span className="min-w-0 flex-1 truncate">{tag.name}</span>
        <span className="text-[13px] text-muted-foreground tabular-nums">{tag.pages.length}</span>
      </button>
      <div id={contentId} hidden={!isOpen}>
        {/* A closed tag's rows aren't built: all of them together can be the whole vault. */}
        {isOpen ? (
          <div className="pl-[22px]">
            {children}
            <Link
              href={tagHref(tag.id)}
              className="flex h-11 items-center gap-1.5 rounded-xl pl-[42px] text-sm font-semibold text-app outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring sm:h-9"
            >
              <span className="truncate">Everything tagged {tag.name}</span>
              <ChevronRight className="size-[15px] shrink-0" aria-hidden />
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function PageRow({ page, isCurrent, onSelectPage }: { page: PageLink; isCurrent: boolean; onSelectPage: (pageId: string) => void }) {
  return (
    <Link
      href={`/notes/${page.id}`}
      {...dragProps("note", page.id)}
      onClick={selectPageOnClick(onSelectPage, page.id)}
      aria-current={isCurrent ? "page" : undefined}
      className={cn(
        "flex min-h-11 items-center gap-2.5 rounded-xl px-2.5 py-1 text-[15px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9 sm:text-sm",
        isCurrent ? "bg-app-tint" : "hover:bg-accent/60",
      )}
    >
      <PageIcon emoji={page.emoji} size={18} className="size-[18px] w-[22px] shrink-0" fallbackClassName="text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{page.title || "Untitled note"}<LockMark page={page} /></span>
    </Link>
  );
}

/** The phone's home for the panel: a drawer from the left edge. */
export function NotesPagesDrawer({
  open,
  onOpenChange,
  onCreate,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: () => void;
  children: ReactNode;
}) {
  return (
    <Drawer direction="left" open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="h-full overflow-hidden data-[vaul-drawer-direction=left]:w-[312px] data-[vaul-drawer-direction=left]:max-w-[85vw]">
        <div className="flex shrink-0 items-center px-2.5 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)] pb-2">
          <DrawerTitle className="app-dot flex-1 px-2.5 text-[26px] leading-none font-bold tracking-tight">Notes</DrawerTitle>
          <DrawerDescription className="sr-only">Open another note, or start a new one.</DrawerDescription>
          <button type="button" onClick={onCreate} aria-label="New note" className={cn(ICON_BUTTON, "text-app")}>
            <Plus className="size-[22px]" aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)]">
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
