"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import { Folder, Plus, SmilePlus, Tag as TagIcon, TextQuote } from "lucide-react";

import { FolderSelector } from "@/components/notes/folders/FolderPicker";
import { IconPicker } from "@/components/notes/IconPicker";
import { SpriteIcon } from "@/components/notes/SpriteIcon";
import { TagPill } from "@/components/tags/TagPill";
import { TagSelector } from "@/components/tags/TagSelector";
import { Picker, PickerContent, PickerTrigger } from "@/components/ui/picker";
import { useFolders } from "@/hooks/use-folders";
import { useAllTags } from "@/hooks/use-tags";
import { folderPath } from "@/lib/notes/folder-tree";
import { cn } from "@/lib/shared/utils";

import { MAX_PAGE_TAGS } from "./NoteBars";
import { HEAD_CHIP } from "./ui";

export type NoteHeadProps = {
  /** Shown to be read, with nothing that changes it. */
  isReadOnly?: boolean;
  hasBanner: boolean;
  selectedTagIdsDraft: string[];
  folderId: string | null;
  titleDraft: string;
  titleError: string | null;
  summaryDraft: string;
  emoji: string | null;
  isEmojiPickerOpen: boolean;
  /** "Add banner", shown while the page has none. */
  bannerSlot?: ReactNode;
  onTitleChange: (value: string) => void;
  onCommitTitle: () => void | Promise<void>;
  onSummaryChange: (value: string) => void;
  onEmojiPickerOpenChange: (open: boolean) => void;
  onSelectEmoji: (emoji: string | null) => void;
  onSelectedTagIdsChange: (tagIds: string[]) => void;
  onFolderChange: (folderId: string | null) => void;
};

/** Whether this key press belongs to an input method: its Enter accepts a word, not the field. */
const isComposing = (event: React.KeyboardEvent) => event.nativeEvent.isComposing || event.keyCode === 229;

/** A note's own heading: icon, title, one-line summary and tags. */
export function NoteHead({
  isReadOnly = false,
  hasBanner,
  selectedTagIdsDraft,
  folderId,
  titleDraft,
  titleError,
  summaryDraft,
  emoji,
  isEmojiPickerOpen,
  bannerSlot,
  onTitleChange,
  onCommitTitle,
  onSummaryChange,
  onEmojiPickerOpenChange,
  onSelectEmoji,
  onSelectedTagIdsChange,
  onFolderChange,
}: NoteHeadProps) {
  const { tags: allTags } = useAllTags();
  const path = folderPath(useFolders().tree, folderId).map((folder) => folder.name);
  // What a note is still without waits behind one button.
  const [isAdding, setIsAdding] = useState(false);
  const addId = useId();
  const [isEditingSummary, setIsEditingSummary] = useState(false);

  const visibleTags = useMemo(
    () => selectedTagIdsDraft.flatMap((tagId) => allTags.filter((tag) => tag.id === tagId)),
    [allTags, selectedTagIdsDraft],
  );

  // The tag button sits by the tags, or under Add while there are none. While it is
  // open it stays where it was pressed: moving it would close it on the first tag.
  const [openedByTags, setOpenedByTags] = useState<boolean | null>(null);
  const isByTags = openedByTags ?? visibleTags.length > 0;

  const iconPicker = (trigger: ReactNode, className: string, label: string) => (
    <Picker open={isEmojiPickerOpen} onOpenChange={onEmojiPickerOpenChange}>
      <PickerTrigger aria-label={label} title={label} disabled={isReadOnly} className={className}>
        {trigger}
      </PickerTrigger>
      <PickerContent title="Icon" className="w-auto p-2">
        <IconPicker
          value={emoji}
          onSelect={(icon) => onSelectEmoji(icon)}
          onClear={() => onSelectEmoji(null)}
        />
      </PickerContent>
    </Picker>
  );

  const hasSummary = summaryDraft.trim() !== "";
  const needsSummary = !hasSummary && !isEditingSummary;
  const isInFolder = path.length > 0;
  const canAdd = !isReadOnly && (!isByTags || !isInFolder || !emoji || !hasBanner || needsSummary);

  const tagPicker = (
    <TagSelector
      selectedTagIds={selectedTagIdsDraft}
      onSelectedTagIdsChange={onSelectedTagIdsChange}
      onOpenChange={(open) => setOpenedByTags(open ? isByTags : null)}
      showSelectedTags={false}
      maxSelected={MAX_PAGE_TAGS}
      popoverWidthClassName="w-[260px]"
      triggerProps={{ "aria-label": visibleTags.length > 0 ? "Edit tags" : "Add tags" }}
      triggerClassName={HEAD_CHIP}
      triggerContent={
        <>
          <TagIcon className="size-4" aria-hidden />
          {visibleTags.length > 0 ? "Edit" : "Tags"}
        </>
      }
    />
  );

  const folderPicker = (label: ReactNode) => (
    <FolderSelector
      title="Folder"
      value={isInFolder ? folderId : null}
      onPick={onFolderChange}
      triggerProps={{ type: "button", className: HEAD_CHIP, "aria-label": isInFolder ? `In ${path.join(", ")}. Change folder` : "Add to folder", title: path.join(" › ") || undefined }}
    >
      <Folder className="size-4" aria-hidden />
      <span className="max-w-44 truncate">{label}</span>
    </FolderSelector>
  );

  return (
    <header className={cn(!hasBanner ? "pt-3 sm:pt-5" : !emoji && "pt-4")}>
      {emoji
        ? iconPicker(
            <>
              <SpriteIcon name={emoji} size={44} className="sm:hidden" />
              <SpriteIcon name={emoji} size={56} className="max-sm:hidden" />
            </>,
            cn(
              "relative z-[1] mb-1 -ml-1 grid place-items-center rounded-2xl p-1 outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
              hasBanner && "-mt-7 sm:-mt-9",
            ),
            "Change icon",
          )
        : null}

      {/* The mirror gives the field its height, with room under the last line for a g or a y, and carries the dot after the last word. */}
      <div className="grid font-heading text-[38px] leading-[1.08] font-bold tracking-tight break-words sm:text-[50px]">
        <span aria-hidden className="pointer-events-none col-start-1 row-start-1 pb-[0.12em] whitespace-pre-wrap text-transparent [overflow-wrap:anywhere]">
          {titleDraft || "Untitled"}
          {/* Out of the flow, so it stays by the last word even when that word fills its line. */}
          {titleDraft ? <span className="absolute text-app">.</span> : null}
        </span>
        <textarea
          value={titleDraft}
          rows={1}
          readOnly={isReadOnly}
          aria-label="Page title"
          aria-invalid={titleError ? true : undefined}
          placeholder="Untitled"
          // A title is one line of text however many it wraps to.
          onChange={(event) => onTitleChange(event.target.value.replace(/\n/g, " "))}
          onBlur={() => void onCommitTitle()}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || isComposing(event)) return;
            event.preventDefault();
            event.currentTarget.blur();
          }}
          className="col-start-1 row-start-1 block h-full w-full resize-none overflow-hidden bg-transparent p-0 text-foreground outline-none [overflow-wrap:anywhere] placeholder:text-muted-foreground/55"
        />
      </div>
      {titleError ? <p role="alert" className="mt-1 text-sm text-red-700 dark:text-red-300">{titleError}</p> : null}

      {isEditingSummary && !isReadOnly ? (
        <textarea
          autoFocus
          value={summaryDraft}
          rows={1}
          aria-label="Summary"
          placeholder="What this note is about"
          onFocus={(event) => event.currentTarget.setSelectionRange(summaryDraft.length, summaryDraft.length)}
          onChange={(event) => onSummaryChange(event.target.value)}
          onBlur={() => setIsEditingSummary(false)}
          onKeyDown={(event) => {
            // Shift+Enter starts another line.
            if ((event.key !== "Enter" || event.shiftKey) && event.key !== "Escape") return;
            if (isComposing(event)) return;
            event.preventDefault();
            event.currentTarget.blur();
          }}
          className="mt-2.5 block field-sizing-content min-h-[1.5em] w-full resize-none bg-transparent p-0 font-serif text-[17px] leading-normal text-muted-foreground italic outline-none placeholder:text-muted-foreground/55"
        />
      ) : hasSummary ? (
        <button
          type="button"
          disabled={isReadOnly}
          onClick={() => setIsEditingSummary(true)}
          title={isReadOnly ? undefined : "Edit summary"}
          className="mt-2.5 block w-full rounded-md text-left font-serif text-[17px] leading-normal whitespace-pre-wrap text-muted-foreground italic outline-none [overflow-wrap:anywhere] focus-visible:ring-2 focus-visible:ring-ring"
        >
          {summaryDraft}
        </button>
      ) : null}

      {/* A chip that leads a line is pulled left by its padding, so each line starts at the text's edge. */}
      {visibleTags.length > 0 || !isReadOnly ? (
        <div className={cn("mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1", !isReadOnly && (isInFolder || visibleTags.length === 0) && "-ml-3")}>
          {isInFolder && !isReadOnly ? folderPicker(path.at(-1)) : null}
          {visibleTags.map((tag) => (
            <TagPill key={tag.id} tag={tag} linked size="md" />
          ))}
          {isByTags && !isReadOnly ? tagPicker : null}
          {canAdd ? (
            <button type="button" aria-expanded={isAdding} aria-controls={addId} onClick={() => setIsAdding(!isAdding)} className={HEAD_CHIP}>
              <Plus className={cn("size-4 transition-transform motion-reduce:transition-none", isAdding && "rotate-45")} aria-hidden />
              {isAdding ? "Close" : "Add"}
            </button>
          ) : null}
        </div>
      ) : null}
      {canAdd && isAdding ? (
        <div id={addId} role="group" aria-label="Add to this note" className="-ml-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 animate-in duration-150 fade-in-0 slide-in-from-top-1 motion-reduce:animate-none">
          {isByTags ? null : tagPicker}
          {isInFolder ? null : folderPicker("Folder")}
          {!emoji
            ? iconPicker(
                <>
                  <SmilePlus className="size-4" aria-hidden />
                  Icon
                </>,
                HEAD_CHIP,
                "Add icon",
              )
            : null}
          {hasBanner ? null : bannerSlot}
          {needsSummary ? (
            <button type="button" aria-label="Add summary" onClick={() => setIsEditingSummary(true)} className={HEAD_CHIP}>
              <TextQuote className="size-4" aria-hidden />
              Summary
            </button>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
