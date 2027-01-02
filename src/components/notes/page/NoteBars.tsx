"use client";

import { useState, type ReactNode } from "react";
import { ALargeSmall, ChevronsDownUp, ChevronsUpDown, Copy, Ellipsis, FileCode, FolderInput, Image as ImageIcon, KeyRound, Keyboard, Link2, ListChecks, List, Lock, LockKeyhole, LockOpen, PanelLeft, Pencil, PencilOff, Plus, Redo2, Search, Star, Tag, Timer, Trash2, Type, Undo2 } from "lucide-react";

import { SyncIndicator } from "@/components/SyncIndicator";
import { EventComposeDialog } from "@/components/events/EventLogNow";
import { MarkdownCheatsheetDialog } from "@/components/notes/MarkdownCheatsheetDialog";
import { FolderPickerDialog } from "@/components/notes/folders/FolderPicker";
import { MoreMenu } from "@/components/shell/AppBar";
import { TagSelector } from "@/components/tags/TagSelector";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ShareItem } from "@/components/shell/ShareItem";
import type { LockTask } from "@/components/notes/locked/LockDialog";
import type { InkColor, InkKind } from "@/lib/notes/editor/ink";
import type { NoteText } from "@/lib/notes/note-text";
import { NoteTextDialog } from "./NoteTextDialog";
import { keepFocus, TextColorButton, type InkAtCaret } from "./TextColorButton";
import type { TextFormat } from "./TextFormatRows";
import type { CopyFormat } from "./useNotePageActions";
import { starred } from "@/lib/shared/flourish";
import { cn } from "@/lib/shared/utils";

/** A page holds this many tags at most. */
export const MAX_PAGE_TAGS = 5;

const BAR_BUTTON =
  "grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35 sm:size-9";

function BarButton({ label, className, children, ...props }: { label: string } & React.ComponentProps<"button">) {
  return (
    <button type="button" aria-label={label} title={label} className={cn(BAR_BUTTON, className)} {...props}>
      {children}
    </button>
  );
}

// ─── The bar over an open note ───────────────────────────────────────────────

export type NoteBarProps = {
  pageId: string;
  timestamp: { relative: string; absolute: string } | null;
  showAbsoluteTime: boolean;
  onToggleTimestamp: () => void;
  isFavorite: boolean;
  text: NoteText;
  onTextChange: (change: Partial<NoteText>) => void;
  folderId: string | null;
  onMoveToFolder: (folderId: string | null) => void;
  /** Takes no edits until they are allowed again. Not encrypted: that is `lock`. */
  isReadOnly: boolean;
  onToggleReadOnly: () => void;
  onFind: () => void;
  /** Whether the note has anything to fold, and whether any of it is folded. */
  getFolding: () => { any: boolean; folded: boolean };
  onFoldAll: (folded: boolean) => void;
  /** Whether the open note has loaded; its own actions wait for it. */
  isReady: boolean;
  /** Whether it has a lock, and whether that is open now. A shut one has no text to work with. */
  lock: "none" | "shut" | "open";
  onChangeLock: (task: LockTask | "close") => void;
  isPagesOpen: boolean;
  onTogglePages: () => void;
  onOpenOutline: () => void;
  onToggleFavorite: () => void;
  onCopyDocument: (format: CopyFormat) => void;
  /** The note as plain words, to share. */
  getText: () => string;
  onDelete: () => void;
  onUndo: () => void;
  onRedo: () => void;
  getInk: () => InkAtCaret;
  onInk: (kind: InkKind, color: InkColor | null) => void;
  canUndo: boolean;
  canRedo: boolean;
  /** The path to this page. */
  path: ReactNode;
  /** Hides the outline button where the margin already shows the outline. */
  outlineButtonClassName?: string;
};

function EditedTime({ timestamp, showAbsoluteTime, onToggleTimestamp, className }: Pick<NoteBarProps, "timestamp" | "showAbsoluteTime" | "onToggleTimestamp"> & { className?: string }) {
  if (!timestamp) return null;
  return (
    <button
      type="button"
      onClick={onToggleTimestamp}
      title={timestamp.absolute}
      className={cn("truncate rounded-md text-left text-[13px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring", className)}
    >
      {showAbsoluteTime ? timestamp.absolute : `Edited ${timestamp.relative}`}
    </button>
  );
}

function FavoriteButton({ isFavorite, isReady, onToggleFavorite }: Pick<NoteBarProps, "isFavorite" | "isReady" | "onToggleFavorite">) {
  return (
    <BarButton
      label={isFavorite ? "Remove from favorites" : "Add to favorites"}
      aria-pressed={isFavorite}
      disabled={!isReady}
      onClick={(event) => {
        starred(event.currentTarget, !isFavorite);
        onToggleFavorite();
      }}
      className={cn(isFavorite && "text-app hover:text-app")}
    >
      <Star className={cn("size-5 sm:size-[18px]", isFavorite && "fill-current")} aria-hidden />
    </BarButton>
  );
}

/** The phone's top bar: the pages drawer, when the note was edited, and what to do with it, over the path. */
export function NotePhoneBar(props: NoteBarProps) {
  return (
    <div className="shrink-0 border-b border-border bg-background px-2 pt-[env(safe-area-inset-top,0px)] sm:hidden" data-notes-phone-bar>
      <div className="flex h-[46px] items-center">
        <BarButton label="Notes" aria-expanded={props.isPagesOpen} onClick={props.onTogglePages}>
          <PanelLeft className="size-[21px]" aria-hidden />
        </BarButton>
        <div className="flex min-w-0 flex-1 pl-1">
          <EditedTime {...props} className="h-11" />
        </div>
        <SyncIndicator dotOnly />
        <BarButton label="In this note" disabled={!props.isReady || props.lock === "shut"} onClick={props.onOpenOutline}>
          <List className="size-5" aria-hidden />
        </BarButton>
        <FavoriteButton {...props} />
        <NotePageMenu key={props.pageId} {...props} placement="phone" />
      </div>
      <div className="-mt-1 px-2.5">{props.path}</div>
    </div>
  );
}

/** The slim bar over the note on a desktop. */
export function NoteDesktopBar(props: NoteBarProps) {
  return (
    <div data-notes-chrome-bar className="hidden h-[52px] shrink-0 items-center gap-1 border-b border-border px-3 sm:flex">
      <BarButton
        label={props.isPagesOpen ? "Hide notes panel" : "Show notes panel"}
        aria-pressed={props.isPagesOpen}
        onClick={props.onTogglePages}
      >
        <PanelLeft className="size-[18px]" aria-hidden />
      </BarButton>
      <div className="min-w-0 flex-1 px-1.5">{props.path}</div>
      <EditedTime {...props} className="mr-1.5 h-9 shrink-0" />
      <TextColorButton disabled={!props.isReady || props.isReadOnly || props.lock === "shut"} side="bottom" className={BAR_BUTTON} iconClassName="size-[18px]" getInk={props.getInk} onInk={props.onInk} />
      <BarButton label="Undo" disabled={!props.canUndo} onClick={props.onUndo}>
        <Undo2 className="size-[18px]" aria-hidden />
      </BarButton>
      <BarButton label="Redo" disabled={!props.canRedo} onClick={props.onRedo}>
        <Redo2 className="size-[18px]" aria-hidden />
      </BarButton>
      <BarButton label="In this note" disabled={!props.isReady || props.lock === "shut"} onClick={props.onOpenOutline} className={props.outlineButtonClassName}>
        <List className="size-[18px]" aria-hidden />
      </BarButton>
      <FavoriteButton {...props} />
      <NotePageMenu key={props.pageId} {...props} placement="desktop" />
    </div>
  );
}

/** Folds every part of the note, or opens them all. Asks what there is as the menu opens. */
function FoldItem({ getFolding, onFoldAll }: Pick<NoteBarProps, "getFolding" | "onFoldAll">) {
  const [{ any, folded }] = useState(getFolding);
  if (!any) return null;
  return (
    <DropdownMenuItem onClick={() => onFoldAll(!folded)}>
      {folded ? <ChevronsUpDown aria-hidden /> : <ChevronsDownUp aria-hidden />}
      {folded ? "Unfold all" : "Fold all"}
    </DropdownMenuItem>
  );
}

/**
 * The page's own actions. On a phone they lead the screen's More menu; a desktop
 * has that menu in its header already, so there they stand alone.
 */
function NotePageMenu({
  pageId,
  folderId,
  onMoveToFolder,
  isReady,
  lock,
  onChangeLock,
  onCopyDocument,
  getText,
  onDelete,
  text,
  onTextChange,
  isReadOnly,
  onToggleReadOnly,
  onFind,
  getFolding,
  onFoldAll,
  placement,
}: Pick<NoteBarProps, "pageId" | "folderId" | "onMoveToFolder" | "isReady" | "lock" | "onChangeLock" | "onCopyDocument" | "getText" | "onDelete" | "isReadOnly" | "onToggleReadOnly" | "text" | "onTextChange" | "onFind" | "getFolding" | "onFoldAll"> & { placement: "phone" | "desktop" }) {
  const [isCheatsheetOpen, setIsCheatsheetOpen] = useState(false);
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [isTextOpen, setIsTextOpen] = useState(false);
  const [isFolderOpen, setIsFolderOpen] = useState(false);

  const hasText = isReady && lock !== "shut";

  // A dialog hides everything behind it from assistive tech, so nothing back
  // there may still hold the focus when one opens.
  const fromMenu = (open: () => void) => () => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    open();
  };

  const items = (
    <>
      <DropdownMenuItem disabled={!hasText} onClick={onFind}>
        <Search aria-hidden />
        Find in note
      </DropdownMenuItem>
      <FoldItem getFolding={getFolding} onFoldAll={onFoldAll} />
      <DropdownMenuItem disabled={!hasText} onClick={fromMenu(() => setIsTextOpen(true))}>
        <ALargeSmall aria-hidden />
        Font and size
      </DropdownMenuItem>
      <DropdownMenuItem disabled={!hasText} onClick={onToggleReadOnly}>
        {isReadOnly ? <Pencil aria-hidden /> : <PencilOff aria-hidden />}
        {isReadOnly ? "Allow editing" : "Make read-only"}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem disabled={!isReady} onClick={fromMenu(() => setIsLogOpen(true))}>
        <Timer aria-hidden />
        Log an event
      </DropdownMenuItem>
      <DropdownMenuItem disabled={!isReady} onClick={fromMenu(() => setIsFolderOpen(true))}>
        <FolderInput aria-hidden />
        Move to folder
      </DropdownMenuItem>
      {lock === "none" ? (
        <DropdownMenuItem disabled={!isReady} onClick={fromMenu(() => onChangeLock("lock"))}>
          <Lock aria-hidden />
          Lock with password
        </DropdownMenuItem>
      ) : null}
      {lock === "open" ? (
        <>
          <DropdownMenuItem onClick={fromMenu(() => onChangeLock("close"))}>
            <Lock aria-hidden />
            Lock now
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <LockKeyhole aria-hidden />
              Lock options
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem onClick={fromMenu(() => onChangeLock("password"))}>
                <KeyRound aria-hidden />
                Change password
              </DropdownMenuItem>
              <DropdownMenuItem onClick={fromMenu(() => onChangeLock("remove"))}>
                <LockOpen aria-hidden />
                Remove lock
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </>
      ) : null}
      <DropdownMenuSeparator />
      <DropdownMenuSub>
        <DropdownMenuSubTrigger disabled={!hasText}>
          <Copy aria-hidden />
          Copy as
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuItem onClick={() => onCopyDocument("text")}>
            <Type aria-hidden />
            Text
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onCopyDocument("markdown")}>
            <FileCode aria-hidden />
            Markdown
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onCopyDocument("image")}>
            <ImageIcon aria-hidden />
            Image
          </DropdownMenuItem>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <ShareItem disabled={!hasText} getText={getText} />
      <DropdownMenuItem onClick={fromMenu(() => setIsCheatsheetOpen(true))}>
        <Keyboard aria-hidden />
        Shortcuts
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem disabled={!isReady} variant="destructive" onClick={fromMenu(onDelete)}>
        <Trash2 aria-hidden />
        Delete note
      </DropdownMenuItem>
    </>
  );

  return (
    <>
      {placement === "phone" ? (
        <MoreMenu items={items} current="notes" placement="phone" isLong />
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger className={BAR_BUTTON} aria-label="Note actions" title="Note actions">
            <Ellipsis className="size-[18px]" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            {items}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <NoteTextDialog text={text} onChange={onTextChange} open={isTextOpen} onOpenChange={setIsTextOpen} />
      <MarkdownCheatsheetDialog open={isCheatsheetOpen} onOpenChange={setIsCheatsheetOpen} />
      <FolderPickerDialog open={isFolderOpen} onOpenChange={setIsFolderOpen} title="Move to folder" value={folderId} onPick={onMoveToFolder} />
      <EventComposeDialog subjectId={pageId} subjectKind="note" open={isLogOpen} onOpenChange={setIsLogOpen} />
    </>
  );
}

// ─── The phone's tools ───────────────────────────────────────────────────────

type NoteToolsProps = {
  isReady: boolean;
  isReadOnly: boolean;
  onAllowEditing: () => void;
  getInk: () => InkAtCaret;
  onInk: (kind: InkKind, color: InkColor | null) => void;
  canUndo: boolean;
  canRedo: boolean;
  tagIds: string[];
  onInsert: () => void;
  onLink: () => void;
  onChecklist: () => void;
  /** What the format button does besides colors. */
  format: TextFormat;
  onTagIdsChange: (tagIds: string[]) => void;
  onUndo: () => void;
  onRedo: () => void;
};

/**
 * The tools in the phone's app bar. None takes the focus (`keepFocus`): that
 * would drop the keyboard and the caret the tool is about to work at.
 */
export function NoteTools({ isReady, isReadOnly, onAllowEditing, getInk, onInk, format, canUndo, canRedo, tagIds, onInsert, onLink, onChecklist, onTagIdsChange, onUndo, onRedo }: NoteToolsProps) {
  if (isReadOnly) {
    return (
      <>
        <span className="flex min-w-0 flex-1 items-center gap-2.5 pl-3.5 text-[15px] text-muted-foreground">
          <PencilOff className="size-[18px] shrink-0" aria-hidden />
          Read-only
        </span>
        <button type="button" onClick={onAllowEditing} className="h-11 shrink-0 rounded-full px-4 text-[15px] font-semibold text-app outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Allow editing
        </button>
      </>
    );
  }

  return (
    <>
      <BarButton label="Add a block" disabled={!isReady} onClick={onInsert} {...keepFocus}>
        <Plus className="size-5" aria-hidden />
      </BarButton>
      <BarButton label="Link something" disabled={!isReady} onClick={onLink} {...keepFocus}>
        <Link2 className="size-5" aria-hidden />
      </BarButton>
      <BarButton label="Checklist" disabled={!isReady} onClick={onChecklist} {...keepFocus}>
        <ListChecks className="size-5" aria-hidden />
      </BarButton>
      <TextColorButton disabled={!isReady} side="top" className={BAR_BUTTON} iconClassName="size-6" getInk={getInk} onInk={onInk} format={format} />
      <TagSelector
        selectedTagIds={tagIds}
        onSelectedTagIdsChange={onTagIdsChange}
        showSelectedTags={false}
        maxSelected={MAX_PAGE_TAGS}
        align="center"
        popoverWidthClassName="w-[260px]"
        triggerProps={{ "aria-label": "Tags", title: "Tags", disabled: !isReady }}
        triggerClassName={BAR_BUTTON}
        triggerContent={<Tag className="size-[19px]" aria-hidden />}
      />
      <BarButton label="Undo" disabled={!canUndo} onClick={onUndo} {...keepFocus}>
        <Undo2 className="size-5" aria-hidden />
      </BarButton>
      <BarButton label="Redo" disabled={!canRedo} onClick={onRedo} {...keepFocus}>
        <Redo2 className="size-5" aria-hidden />
      </BarButton>
    </>
  );
}
