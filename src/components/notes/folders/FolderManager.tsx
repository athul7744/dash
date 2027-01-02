"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { Check, ChevronDown, FolderInput, FolderX, LayoutGrid, ListChecks, ListTree, Pencil, Trash2, X, type LucideIcon } from "lucide-react";

import { LockMark } from "@/components/notes/locked/LockMark";
import { TagDots } from "@/components/notes/page/overview-views";
import type { NoteTag } from "@/components/notes/page/types";
import { PageIcon, selectPageOnClick } from "@/components/notes/page/ui";
import { formatTimestampLabel } from "@/components/notes/page/utils";
import { EmptyState } from "@/components/shell/EmptyState";
import { ViewSwitch } from "@/components/shell/ViewSwitch";
import { useToast } from "@/components/toast/ToastProvider";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { useFolders } from "@/hooks/use-folders";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useStoredChoice } from "@/hooks/use-stored-choice";
import { deleteItems } from "@/lib/notes/delete-items";
import { flattenFolders, folderPath, foldersWith, MAX_FOLDER_LEVELS, type FolderNode } from "@/lib/notes/folder-tree";
import { folderProblem, moveItems, undoMove, type FolderItems } from "@/lib/notes/folders";
import { haptic } from "@/lib/shared/haptics";
import { cn } from "@/lib/shared/utils";

import { dragProps, useFolderDrop } from "./folder-drag";
import { FolderPath, NotesViews, type FolderPlace } from "./FolderBar";
import { FolderEditor } from "./FolderEditor";
import { groupByFolder, type FolderPage } from "./FolderPanelGroup";
import { FolderMark, FolderPickerDialog } from "./FolderPicker";

const VIEWS = [
  { value: "tree", label: "Tree", icon: ListTree },
  { value: "cards", label: "Cards", icon: LayoutGrid },
] as const;

/** Notes shown under a folder before the button for the rest, by view. */
const FIRST_NOTES = { tree: 12, cards: 48 };

const CARD = "min-w-0 rounded-[18px] border border-border bg-card";
const GRID = "grid grid-cols-2 gap-3 sm:gap-4 sm:[grid-template-columns:repeat(auto-fill,minmax(12rem,1fr))]";
const TOOL = "flex h-11 items-center gap-2 rounded-full px-3 text-sm font-medium outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:h-9";

/** How long a press is before it picks, a little under Android's own. */
const LONG_PRESS_MS = 450;

const countOf = (folders: number, notes: number) =>
  [folders > 0 && `${folders} ${folders === 1 ? "folder" : "folders"}`, notes > 0 && `${notes} ${notes === 1 ? "note" : "notes"}`].filter(Boolean).join(" and ");

/** What every folder and note here needs to open or be picked. */
type Actions = {
  isSelecting: boolean;
  /** `inside`: a folder it is in is picked, so it goes along. */
  pickedAs: (id: string, folderId: string | null) => "picked" | "inside" | null;
  onPick: (id: string) => void;
  onOpenFolder: (id: string) => void;
  onSelectPage: (id: string) => void;
  tagsOf: (pageId: string) => NoteTag[];
};

/** All folders: every folder and note as a tree or as cards, to open, pick, move and delete. */
export function FolderManager({
  folders,
  place,
  pages,
  isFiltered,
  openKeys,
  onToggle,
  onOpen,
  onSelectPage,
  tagsOf,
}: {
  folders: ReturnType<typeof useFolders>;
  /** `all`, `unfiled` or a folder's id. */
  place: string;
  /** Every note, or the ones in this place with the chosen tag. */
  pages: FolderPage[];
  /** A tag is chosen: only folders holding one of `pages` show, with how many of them they hold. */
  isFiltered: boolean;
  /** The folders whose notes show in the tree. */
  openKeys: ReadonlySet<string>;
  onToggle: (key: string) => void;
  onOpen: (place: FolderPlace) => void;
  onSelectPage: (pageId: string) => void;
  /** Asked only for the notes drawn. */
  tagsOf: (pageId: string) => NoteTag[];
}) {
  const { tree } = folders;
  const { toast } = useToast();
  const [view, setView] = useStoredChoice("notes-folders-view", VIEWS, "tree");
  const [isSelecting, setIsSelecting] = useState(false);
  const [pickedIds, setPickedIds] = useState<ReadonlySet<string>>(new Set());
  const [isMoving, setIsMoving] = useState(false);
  const [isAskingDelete, setIsAskingDelete] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const isTop = place === "all";
  const path = folderPath(tree, place);
  const byFolder = useMemo(() => groupByFolder(pages), [pages]);
  const shownTree = useMemo(() => (isFiltered ? foldersWith(tree, new Map([...byFolder].map(([id, notes]) => [id, notes.length]))) : tree), [isFiltered, tree, byFolder]);
  const here = isTop ? shownTree : (folderPath(shownTree, place).at(-1)?.children ?? []);
  const notesHere = byFolder.get(isTop ? "unfiled" : place) ?? [];

  const all = useMemo(() => flattenFolders(tree), [tree]);
  const parentOf = useMemo(() => new Map(all.map((folder) => [folder.id, folder.parentId])), [all]);
  const isInPicked = (folderId: string | null) => {
    for (let at = folderId; at; at = parentOf.get(at) ?? null) if (pickedIds.has(at)) return true;
    return false;
  };
  // Read off the live lists, so what is gone from them is never acted on. Something
  // inside a picked folder goes along with it, and isn't an item of its own.
  // A folder goes with all it holds, so its numbers are never the filtered ones.
  const shownIds = useMemo(() => new Set(flattenFolders(shownTree).map((folder) => folder.id)), [shownTree]);
  const pickedFolders = all.filter((folder) => shownIds.has(folder.id) && pickedIds.has(folder.id) && !isInPicked(folder.parentId));
  const pickedPages = pickedIds.size > 0 ? pages.filter((page) => pickedIds.has(page.id) && !isInPicked(page.folderId)) : [];
  const items: FolderItems = { folderIds: pickedFolders.map((folder) => folder.id), pageIds: pickedPages.map((page) => page.id) };
  const pickedCount = pickedFolders.length + pickedPages.length;
  const inner = {
    folders: pickedFolders.reduce((sum, folder) => sum + flattenFolders(folder.children).length, 0),
    notes: pickedFolders.reduce((sum, folder) => sum + folder.total, 0),
  };
  const places = new Set([...pickedFolders.map((folder) => folder.parentId), ...pickedPages.map((page) => page.folderId)]);

  const stop = () => {
    setIsSelecting(false);
    setPickedIds(new Set());
  };
  // Escape, and Android's back button, which sends one.
  useEffect(() => {
    if (!isSelecting) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      setIsSelecting(false);
      setPickedIds(new Set());
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isSelecting]);

  // With a tag chosen, All is the notes that have it, at any depth: a folder would take its other notes along.
  const everything = isFiltered ? pages : [...here, ...notesHere];
  const isEverythingPicked = everything.length > 0 && everything.every((item) => pickedIds.has(item.id));

  /** Do it to what is picked, then offer to undo it. */
  const run = async (act: () => Promise<{ message: string; undo: () => Promise<void> }>, problem: string) => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      const { message, undo } = await act();
      haptic("undoable");
      stop();
      toast({ message, actionLabel: "Undo", onAction: () => void undo().catch(() => toast({ message: "Couldn't undo that", kind: "failed" })) });
    } catch (error) {
      toast({ message: folderProblem(error, problem), kind: "failed" });
    } finally {
      setIsBusy(false);
    }
  };
  const move = (to: string | null) =>
    run(async () => {
      const moved = await moveItems(items, to);
      // A folder just made in the picker isn't in the tree yet.
      const name = to ? (all.find((folder) => folder.id === to)?.name ?? "the new folder") : null;
      return { message: `Moved ${countOf(items.folderIds.length, items.pageIds.length)} ${name ? `to ${name}` : "out of folders"}`, undo: () => undoMove(moved) };
    }, "Couldn't move them");
  const remove = (withContents: boolean) =>
    run(async () => {
      const undo = await deleteItems(items, withContents);
      const gone = withContents ? countOf(items.folderIds.length + inner.folders, items.pageIds.length + inner.notes) : countOf(items.folderIds.length, items.pageIds.length);
      return { message: `Deleted ${gone}`, undo };
    }, "Couldn't delete all of them");

  const actions: Actions = {
    isSelecting,
    pickedAs: (id, folderId) => (isInPicked(folderId) ? "inside" : pickedIds.has(id) ? "picked" : null),
    onPick: (id) => {
      setIsSelecting(true);
      setPickedIds((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        return next;
      });
    },
    onOpenFolder: (id) => onOpen(id),
    onSelectPage,
    tagsOf,
  };
  const isEmpty = here.length === 0 && notesHere.length === 0;

  return (
    <div className={cn(isSelecting && "pb-20")}>
      <div className="mb-3">
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <NotesViews place={place} onOpen={onOpen} />
          <div className="ml-auto flex items-center gap-0.5 sm:gap-2">
            {isEmpty ? null : (
              <button type="button" aria-pressed={isSelecting} aria-label="Select" title="Select" onClick={() => (isSelecting ? stop() : setIsSelecting(true))} className={cn(TOOL, "max-[26rem]:w-11 max-[26rem]:justify-center max-[26rem]:px-0", isSelecting ? "text-app" : "text-muted-foreground")}>
                <ListChecks className="size-[19px] min-[26rem]:hidden" aria-hidden />
                <span className="max-[26rem]:hidden">Select</span>
              </button>
            )}
            <ViewSwitch label="Folder view" options={VIEWS} value={view} onChange={setView} />
          </div>
        </div>
        {isTop ? null : <FolderPath tree={tree} place={place} onOpen={onOpen} />}
        {path.length >= MAX_FOLDER_LEVELS ? <p className="text-[13px] text-muted-foreground">Folders can go {MAX_FOLDER_LEVELS} levels deep, so this one can&apos;t hold another.</p> : null}
      </div>

      {isEmpty ? (
        <EmptyState>{isFiltered ? "No note here has this tag." : isTop ? "No folders yet." : place === "unfiled" ? "Every note is in a folder." : "Nothing in this folder yet."}</EmptyState>
      ) : view === "cards" ? (
        <div className="space-y-6">
          {here.length > 0 ? (
            <Group label="Folders">
              <div className={GRID}>{here.map((folder) => <FolderCard key={folder.id} folder={folder} {...actions} />)}</div>
            </Group>
          ) : null}
          {notesHere.length > 0 ? (
            <Group label={isTop ? "Notes in no folder" : "Notes"}>
              <Capped pages={notesHere} first={FIRST_NOTES.cards} className={GRID}>{(page) => <NoteCard key={page.id} page={page} {...actions} />}</Capped>
            </Group>
          ) : null}
        </div>
      ) : (
        <div className="grid items-start gap-3 sm:grid-cols-2 sm:gap-[18px] xl:grid-cols-3">
          {here.map((top) => (
            <section key={top.id} aria-label={top.name} className={cn(CARD, "p-1")}>
              {flattenFolders([top]).map((folder) => (
                <FolderRow key={folder.id} folder={folder} depth={folder.depth - top.depth} pages={byFolder.get(folder.id) ?? []} isOpen={openKeys.has(folder.id)} onToggle={() => onToggle(folder.id)} {...actions} />
              ))}
            </section>
          ))}
          {notesHere.length > 0 ? (
            <section aria-label={isTop ? "No folder" : "Notes"} className={cn(CARD, "p-1")}>
              {isTop ? (
                <UnfiledRow pages={notesHere} isOpen={openKeys.has("unfiled")} onToggle={() => onToggle("unfiled")} {...actions} />
              ) : (
                <Capped pages={notesHere} first={FIRST_NOTES.tree}>{(page) => <NoteRow key={page.id} page={page} {...actions} />}</Capped>
              )}
            </section>
          ) : null}
        </div>
      )}

      {isSelecting ? (
        <div
          role="toolbar"
          aria-label="Picked items"
          data-closes-on-back
          // On a phone it lies over the New note button, which would only be in the way.
          className="fixed inset-x-3 z-[41] mx-auto flex h-14 max-w-xl items-center gap-0.5 rounded-full border border-border bg-popover pr-1.5 pl-5 shadow-lg animate-in duration-150 fade-in-0 slide-in-from-bottom-2 motion-reduce:animate-none max-sm:bottom-[calc(var(--main-button-bottom)-4px)] sm:bottom-6"
        >
          <p role="status" className="mr-auto min-w-0 truncate text-sm font-semibold tabular-nums">
            {pickedCount}
            <span className="max-[22.4rem]:sr-only"> picked</span>
          </p>
          <button type="button" onClick={() => setPickedIds(isEverythingPicked ? new Set() : new Set(everything.map((item) => item.id)))} className={TOOL}>
            {isEverythingPicked ? "None" : "All"}
          </button>
          {pickedFolders.length === 1 && pickedPages.length === 0 ? <BarButton icon={Pencil} label="Edit" disabled={isBusy} onClick={() => setEditingId(items.folderIds[0])} /> : null}
          <BarButton icon={FolderInput} label="Move" disabled={pickedCount === 0 || isBusy} onClick={() => setIsMoving(true)} />
          <BarButton icon={Trash2} label="Delete" disabled={pickedCount === 0 || isBusy} className="text-red-700 dark:text-red-300" onClick={() => (inner.folders + inner.notes > 0 ? setIsAskingDelete(true) : void remove(false))} />
          <button type="button" onClick={stop} aria-label="Stop selecting" title="Stop selecting" className={cn(TOOL, "w-11 justify-center px-0 sm:w-9")}>
            <X className="size-[18px]" aria-hidden />
          </button>
        </div>
      ) : null}

      <FolderPickerDialog
        open={isMoving}
        onOpenChange={setIsMoving}
        title={`Move ${countOf(items.folderIds.length, items.pageIds.length)}`}
        noneLabel={items.folderIds.length > 0 ? "Top level" : "No folder"}
        forFolder={items.folderIds.length > 0}
        movingIds={items.folderIds}
        value={places.size === 1 ? [...places][0] : undefined}
        onPick={(to) => void move(to)}
      />
      <FolderEditor target={editingId ? { id: editingId } : null} onClose={() => setEditingId(null)} />
      <AlertDialog open={isAskingDelete} onOpenChange={setIsAskingDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {countOf(items.folderIds.length, items.pageIds.length)}?</AlertDialogTitle>
            <AlertDialogDescription>
              {items.folderIds.length === 1 ? "The folder holds" : "The folders hold"} {countOf(inner.folders, inner.notes)}. Keep what is inside, or delete it too. Deleted notes go to Trash.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex flex-col gap-2 pt-1 max-sm:[&>button]:h-[52px] max-sm:[&>button]:text-base">
            <AlertDialogAction onClick={() => { setIsAskingDelete(false); void remove(false); }}>Keep what is inside</AlertDialogAction>
            <AlertDialogAction destructive onClick={() => { setIsAskingDelete(false); void remove(true); }}>Delete everything</AlertDialogAction>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function BarButton({ icon: Icon, label, className, ...props }: { icon: LucideIcon; label: string; className?: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} className={cn(TOOL, "max-sm:w-11 max-sm:justify-center max-sm:px-0", className)} {...props}>
      <Icon className="size-[18px]" aria-hidden />
      <span className="max-sm:hidden">{label}</span>
    </button>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label}>
      <h3 className="mb-2 text-[13px] font-medium text-muted-foreground">{label}</h3>
      {children}
    </section>
  );
}

/** A folder's notes, the first of them until the rest are asked for. */
function Capped({ pages, first, className, children }: { pages: FolderPage[]; first: number; className?: string; children: (page: FolderPage) => ReactNode }) {
  const [isAll, setIsAll] = useState(false);
  return (
    <>
      <div className={className}>{(isAll ? pages : pages.slice(0, first)).map(children)}</div>
      {!isAll && pages.length > first ? (
        <Button variant="ghost" onClick={() => setIsAll(true)} className="mt-1 max-sm:h-11">
          Show all {pages.length} notes
        </Button>
      ) : null}
    </>
  );
}

/**
 * The part of a folder or note that is pressed: it opens the item, or while
 * selecting picks it. A long press on a phone starts selecting with it.
 */
function Press({ kind, id, folderId, name, className, children, isSelecting, pickedAs, onPick, onOpenFolder, onSelectPage }: Omit<Actions, "tagsOf"> & { kind: "folder" | "note"; id: string; folderId: string | null; name: string; className: string; children: ReactNode }) {
  // On a touch screen a long press would drag it instead.
  const isTouch = useMediaQuery("(pointer: coarse)");
  const picked = pickedAs(id, folderId);
  const press = useRef({ timer: 0, x: 0, y: 0, wasLong: false });
  const endPress = () => window.clearTimeout(press.current.timer);
  useEffect(() => () => window.clearTimeout(press.current.timer), []);
  const shared = {
    className: cn("outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", className),
    onPointerDown: (event: PointerEvent) => {
      press.current = { timer: 0, x: event.clientX, y: event.clientY, wasLong: false };
      if (event.pointerType !== "touch" || isSelecting) return;
      press.current.timer = window.setTimeout(() => {
        press.current.wasLong = true;
        haptic();
        onPick(id);
      }, LONG_PRESS_MS);
    },
    onPointerMove: (event: PointerEvent) => {
      if (Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > 10) endPress();
    },
    onPointerUp: endPress,
    onPointerCancel: endPress,
    // The finger lifting after a long press is no press of its own.
    onClickCapture: (event: MouseEvent) => {
      if (!press.current.wasLong) return;
      press.current.wasLong = false;
      event.preventDefault();
      event.stopPropagation();
    },
    onContextMenu: (event: MouseEvent) => {
      if (isTouch) event.preventDefault();
    },
  };
  if (isSelecting) {
    return (
      <button type="button" role="checkbox" aria-checked={picked !== null} aria-label={name} disabled={picked === "inside"} onClick={() => onPick(id)} {...shared}>
        <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-full border-2", picked ? "border-app bg-app text-on-app" : "border-muted-foreground/50", picked === "inside" && "opacity-50")}>
          {picked ? <Check className="size-3.5" strokeWidth={3} /> : null}
        </span>
        {children}
      </button>
    );
  }
  const drag = isTouch ? { draggable: false } : dragProps(kind, id);
  return kind === "folder" ? (
    <button type="button" onClick={() => onOpenFolder(id)} {...drag} {...shared}>{children}</button>
  ) : (
    <Link href={`/notes/${id}`} onClick={selectPageOnClick(onSelectPage, id)} {...drag} {...shared}>{children}</Link>
  );
}

/* ============================ Tree ============================ */

const ROW = "flex h-12 w-full min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2.5 text-left sm:h-10";

function NotesArrow({ name, isOpen, onToggle, contentId }: { name: string; isOpen: boolean; onToggle: () => void; contentId: string }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isOpen}
      aria-controls={contentId}
      aria-label={`Notes in ${name}`}
      className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:size-9"
    >
      <ChevronDown className={cn("size-[17px] transition-transform motion-reduce:transition-none", !isOpen && "-rotate-90")} aria-hidden />
    </button>
  );
}

/** A press on the name opens the folder; the arrow shows its own notes here. */
function FolderRow({ folder, depth, pages, isOpen, onToggle, ...actions }: Actions & { folder: FolderNode; depth: number; pages: FolderPage[]; isOpen: boolean; onToggle: () => void }) {
  const contentId = useId();
  const { isOver, dropProps } = useFolderDrop(folder.id);
  const isShown = isOpen && pages.length > 0;
  return (
    <>
      <div {...dropProps} style={{ paddingLeft: depth * 18 }} className={cn("flex items-center rounded-xl transition-colors hover:bg-accent/60", isOver && "bg-app-tint")}>
        <Press kind="folder" id={folder.id} folderId={folder.parentId} name={folder.name} className={cn(ROW, depth === 0 ? "text-base font-semibold" : "text-[15px] font-medium")} {...actions}>
          <FolderMark color={folder.color} />
          <span className="min-w-0 truncate">{folder.name}</span>
          <span className="text-[13px] font-medium text-muted-foreground tabular-nums">{folder.total}</span>
        </Press>
        {pages.length > 0 ? <NotesArrow name={folder.name} isOpen={isShown} onToggle={onToggle} contentId={contentId} /> : null}
      </div>
      {/* A closed folder's rows aren't built. */}
      <div id={contentId} hidden={!isShown} style={{ paddingLeft: depth * 18 + 18 }}>
        {isShown ? <Capped pages={pages} first={FIRST_NOTES.tree}>{(page) => <NoteRow key={page.id} page={page} {...actions} />}</Capped> : null}
      </div>
    </>
  );
}

function UnfiledRow({ pages, isOpen, onToggle, ...actions }: Actions & { pages: FolderPage[]; isOpen: boolean; onToggle: () => void }) {
  const contentId = useId();
  return (
    <>
      <div className="flex items-center">
        <button type="button" disabled={actions.isSelecting} onClick={() => actions.onOpenFolder("unfiled")} className={cn(ROW, "text-base font-semibold outline-none transition-colors enabled:hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset")}>
          <FolderX className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 truncate">No folder</span>
          <span className="text-[13px] font-medium text-muted-foreground tabular-nums">{pages.length}</span>
        </button>
        <NotesArrow name="no folder" isOpen={isOpen} onToggle={onToggle} contentId={contentId} />
      </div>
      <div id={contentId} hidden={!isOpen} className="pl-[18px]">
        {isOpen ? <Capped pages={pages} first={FIRST_NOTES.tree}>{(page) => <NoteRow key={page.id} page={page} {...actions} />}</Capped> : null}
      </div>
    </>
  );
}

function NoteRow({ page, ...actions }: Actions & { page: FolderPage }) {
  const name = page.title || "Untitled note";
  return (
    <Press kind="note" id={page.id} folderId={page.folderId} name={name} className={cn(ROW, "max-sm:h-11 sm:h-9 text-[15px] font-medium transition-colors hover:bg-accent/60 sm:text-sm")} {...actions}>
      <PageIcon emoji={page.emoji} size={18} className="size-[18px] shrink-0" fallbackClassName="text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{name}<LockMark page={page} /></span>
      <TagDots tags={actions.tagsOf(page.id)} unnamed className="shrink-0 gap-1" />
    </Press>
  );
}

/* ============================ Cards ============================ */

const TILE = "flex h-full min-h-28 w-full flex-col items-start gap-2 rounded-[17px] p-3.5 text-left transition-colors hover:bg-accent/40";

/** On a card the tick sits in the corner, clear of the icon. */
const TICK_IN_CORNER = "relative [&>[role=checkbox]>span:first-child]:absolute [&>[role=checkbox]>span:first-child]:top-3.5 [&>[role=checkbox]>span:first-child]:right-3.5";

function FolderCard({ folder, ...actions }: Actions & { folder: FolderNode }) {
  const { isOver, dropProps } = useFolderDrop(folder.id);
  return (
    <div {...dropProps} className={cn(CARD, TICK_IN_CORNER, isOver && "border-app bg-app-tint")}>
      <Press kind="folder" id={folder.id} folderId={folder.parentId} name={folder.name} className={TILE} {...actions}>
        <FolderMark color={folder.color} className="size-9" />
        <span className="mt-auto line-clamp-2 font-heading text-[17px] leading-tight font-bold [overflow-wrap:anywhere]">{folder.name}</span>
        <span className="text-[13px] text-muted-foreground">{countOf(folder.children.length, folder.total) || "Empty"}</span>
      </Press>
    </div>
  );
}

function NoteCard({ page, ...actions }: Actions & { page: FolderPage }) {
  const name = page.title || "Untitled note";
  const tags = actions.tagsOf(page.id);
  return (
    <div className={cn(CARD, TICK_IN_CORNER)}>
      <Press kind="note" id={page.id} folderId={page.folderId} name={name} className={TILE} {...actions}>
        <PageIcon emoji={page.emoji} size={24} className="size-6 shrink-0" fallbackClassName="text-muted-foreground" />
        <span className="mt-auto line-clamp-2 text-[15px] leading-snug font-semibold [overflow-wrap:anywhere]">{name}<LockMark page={page} /></span>
        <span className="flex w-full items-center gap-2">
          {/* A card this narrow has room for one name. */}
          <TagDots tags={tags} unnamed={tags.length > 1} className={tags.length > 1 ? "gap-1" : "flex-1"} />
          <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">{formatTimestampLabel(page.updatedAt)?.relative}</span>
        </span>
      </Press>
    </div>
  );
}
