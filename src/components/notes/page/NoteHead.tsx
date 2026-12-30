"use client";

import { useMemo, useState, type ReactNode } from "react";
import { SmilePlus, Tag as TagIcon, TextQuote } from "lucide-react";

import { IconPicker } from "@/components/notes/IconPicker";
import { SpriteIcon } from "@/components/notes/SpriteIcon";
import { TagPill } from "@/components/tags/TagPill";
import { TagSelector } from "@/components/tags/TagSelector";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAllTags } from "@/hooks/use-tags";
import { cn } from "@/lib/shared/utils";

import { MAX_PAGE_TAGS } from "./NoteBars";
import { HEAD_CHIP } from "./ui";

export type NoteHeadProps = {
  /** Shown to be read, with nothing that changes it. */
  isLocked?: boolean;
  hasBanner: boolean;
  selectedTagIdsDraft: string[];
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
};

/** Whether this key press belongs to an input method: its Enter accepts a word, not the field. */
const isComposing = (event: React.KeyboardEvent) => event.nativeEvent.isComposing || event.keyCode === 229;

/** A note's own heading: icon, title, one-line summary and tags. */
export function NoteHead({
  isLocked = false,
  hasBanner,
  selectedTagIdsDraft,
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
}: NoteHeadProps) {
  const { tags: allTags } = useAllTags();
  const [isEditingSummary, setIsEditingSummary] = useState(false);

  const visibleTags = useMemo(
    () => selectedTagIdsDraft.flatMap((tagId) => allTags.filter((tag) => tag.id === tagId)),
    [allTags, selectedTagIdsDraft],
  );

  const iconPicker = (trigger: ReactNode, className: string, label: string) => (
    <Popover open={isEmojiPickerOpen} onOpenChange={onEmojiPickerOpenChange}>
      <PopoverTrigger aria-label={label} title={label} disabled={isLocked} className={className}>
        {trigger}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-2">
        <IconPicker
          value={emoji}
          onSelect={(icon) => onSelectEmoji(icon)}
          onClear={() => onSelectEmoji(null)}
        />
      </PopoverContent>
    </Popover>
  );

  const hasSummary = summaryDraft.trim() !== "";

  const tagPicker = (
    <TagSelector
      selectedTagIds={selectedTagIdsDraft}
      onSelectedTagIdsChange={onSelectedTagIdsChange}
      showSelectedTags={false}
      maxSelected={MAX_PAGE_TAGS}
      popoverWidthClassName="w-[260px]"
      triggerProps={{ "aria-label": visibleTags.length > 0 ? "Edit tags" : "Add tags" }}
      triggerClassName={HEAD_CHIP}
      triggerContent={
        <>
          <TagIcon className="size-4" aria-hidden />
          {visibleTags.length > 0 ? "Edit" : "Add tags"}
        </>
      }
    />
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
          {/* Takes no width, so it can't push the last word to another line than the field's. */}
          {titleDraft ? <span className="-mr-[0.3em] text-app">.</span> : null}
        </span>
        <textarea
          value={titleDraft}
          rows={1}
          readOnly={isLocked}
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

      {isEditingSummary && !isLocked ? (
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
          disabled={isLocked}
          onClick={() => setIsEditingSummary(true)}
          title={isLocked ? undefined : "Edit summary"}
          className="mt-2.5 block w-full rounded-md text-left font-serif text-[17px] leading-normal whitespace-pre-wrap text-muted-foreground italic outline-none [overflow-wrap:anywhere] focus-visible:ring-2 focus-visible:ring-ring"
        >
          {summaryDraft}
        </button>
      ) : null}

      {visibleTags.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1">
          {visibleTags.map((tag) => (
            <TagPill key={tag.id} tag={tag} linked size="md" />
          ))}
          {isLocked ? null : tagPicker}
        </div>
      ) : null}
      {/* On a line of their own, pulled left by a chip's padding, so each line starts at the text's edge. */}
      {isLocked ? null : (
        <div className={cn("-ml-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 empty:hidden", visibleTags.length > 0 ? "mt-1" : "mt-3")}>
          {visibleTags.length === 0 ? tagPicker : null}
          {!emoji
            ? iconPicker(
                <>
                  <SmilePlus className="size-4" aria-hidden />
                  Add icon
                </>,
                HEAD_CHIP,
                "Add icon",
              )
            : null}
          {bannerSlot}
          {!hasSummary && !isEditingSummary ? (
            <button type="button" onClick={() => setIsEditingSummary(true)} className={HEAD_CHIP}>
              <TextQuote className="size-4" aria-hidden />
              Add summary
            </button>
          ) : null}
        </div>
      )}
    </header>
  );
}
