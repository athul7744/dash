"use client";

import type { ReactNode } from "react";
import { useMemo, useRef, useState } from "react";
import { defaultFilter } from "cmdk";
import { Plus } from "lucide-react";

import { PlainTagPills, TagPill } from "@/components/tags/TagPill";
import { useToast } from "@/components/toast/ToastProvider";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useTagUsage } from "@/hooks/use-tagged-items";
import { useAllTags, type TagRow } from "@/hooks/use-tags";
import { DrawnCheck } from "@/components/motion/DrawnCheck";
import { cn } from "@/lib/shared/utils";
import { TAG_NAME_MAX } from "@/lib/tags/manage-tags";
import { thingCount } from "@/lib/tags/tagged-items";
import { createTag } from "@/lib/tasks/tags";

type TagSelectorDensity = "compact" | "default";

const VARIANTS = {
  compact: { trigger: "h-6 px-1.5 text-xs", selectedTags: "mt-0.5" },
  default: { trigger: "h-8 px-2 text-xs border border-transparent", selectedTags: "mt-3" },
} as const;

/** cmdk's id for the "Create" row; a real tag's is its uuid. */
const CREATE = "create-tag";

/** Match on the tag's name alone: an item's `value` is its id, and its text holds a count. */
const byName = (_value: string, search: string, keywords?: string[]) => defaultFilter(keywords?.[0] ?? "", search);

type TagSelectorProps = {
  selectedTagIds: string[];
  onSelectedTagIdsChange: (tagIds: string[]) => void;
  density?: TagSelectorDensity;
  triggerLabel?: string;
  triggerClassName?: string;
  /** Extra props for the trigger itself (aria-label, title, …). */
  triggerProps?: Omit<React.ComponentProps<typeof PopoverTrigger>, "className" | "children">;
  /** Width of the desktop popover. */
  popoverWidthClassName?: string;
  selectedTagsClassName?: string;
  showSelectedTags?: boolean;
  maxSelected?: number;
  triggerContent?: ReactNode;
  /** Where the popover opens relative to the trigger. */
  align?: "start" | "end" | "center";
  /**
   * Offer "Create <query>" for a name no tag has yet. On where this picks tags for
   * an item; off where it filters a list, since creating a tag while filtering is
   * not what the user meant.
   */
  allowCreate?: boolean;
  /** The phone sheet's title. */
  title?: string;
};

/**
 * Find a tag and switch it on or off, or make a new one: a popover beside its
 * trigger on a desktop, a sheet from the bottom on a phone.
 *
 * With `showSelectedTags` the picked tags follow the trigger as pills, each a link
 * to its tag's page.
 */
export function TagSelector({
  selectedTagIds,
  onSelectedTagIdsChange,
  density = "compact",
  triggerLabel = "Tag",
  triggerClassName,
  triggerProps,
  popoverWidthClassName,
  selectedTagsClassName,
  showSelectedTags = true,
  maxSelected,
  triggerContent,
  align = "start",
  allowCreate = true,
  title = "Tags",
}: TagSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const isPhone = useMediaQuery("(max-width: 639px)");
  const { tags: allTags } = useAllTags();

  const variant = VARIANTS[density];
  const selectedTags = useMemo(
    () => selectedTagIds.map((tagId) => allTags.find((tag) => tag.id === tagId)).filter((tag): tag is TagRow => !!tag),
    [allTags, selectedTagIds],
  );

  const triggerClass = triggerContent
    ? cn("shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-ring", triggerClassName)
    : cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
        variant.trigger,
        triggerClassName,
      );
  const triggerBody = (
    <PlainTagPills value>
      {triggerContent ?? (
        <>
          <Plus className="mr-1 h-3.5 w-3.5" aria-hidden />
          {triggerLabel}
        </>
      )}
    </PlainTagPills>
  );
  const picker = (
    <TagPicker
      selectedTagIds={selectedTagIds}
      onSelectedTagIdsChange={onSelectedTagIdsChange}
      maxSelected={maxSelected}
      allowCreate={allowCreate}
    />
  );

  return (
    <>
      {isPhone ? (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
          <DialogTrigger {...(triggerProps as React.ComponentProps<typeof DialogTrigger>)} className={triggerClass}>
            {triggerBody}
          </DialogTrigger>
          <DialogContent className="gap-3 max-sm:overflow-hidden">
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
            </DialogHeader>
            {picker}
          </DialogContent>
        </Dialog>
      ) : (
        <Popover open={isOpen} onOpenChange={setIsOpen}>
          <PopoverTrigger {...triggerProps} className={triggerClass}>
            {triggerBody}
          </PopoverTrigger>
          <PopoverContent aria-label={title} className={cn("w-[300px] min-w-[280px] p-2", popoverWidthClassName)} align={align}>
            {picker}
          </PopoverContent>
        </Popover>
      )}

      {showSelectedTags && selectedTags.length > 0 ? (
        <div className={cn("flex flex-wrap items-center gap-1.5", variant.selectedTags, selectedTagsClassName)}>
          {selectedTags.map((tag) => (
            <TagPill key={tag.id} tag={tag} linked />
          ))}
        </div>
      ) : null}
    </>
  );
}

/** The list itself. Mounted only while open, so its search starts empty and the counts are queried on demand. */
function TagPicker({
  selectedTagIds,
  onSelectedTagIdsChange,
  maxSelected,
  allowCreate,
}: Pick<TagSelectorProps, "selectedTagIds" | "onSelectedTagIdsChange" | "maxSelected"> & { allowCreate: boolean }) {
  const [searchQuery, setSearchQuery] = useState("");
  const { tags: allTags } = useAllTags();
  const { usage, isLoading: usageLoading } = useTagUsage();
  // Enter twice, before the new tag is back from the database, must not add two.
  const creating = useRef(false);
  const { toast } = useToast();

  const hasReachedLimit = maxSelected !== undefined && selectedTagIds.length >= maxSelected;
  const newName = searchQuery.trim();
  const isNew = allowCreate && newName !== "" && !allTags.some((tag) => (tag.name ?? "").toLowerCase() === newName.toLowerCase());
  const canCreate = isNew && !hasReachedLimit;

  const handleCreate = async () => {
    if (!canCreate || creating.current) return;
    creating.current = true;
    try {
      const newId = await createTag(newName);
      onSelectedTagIdsChange([...selectedTagIds, newId]);
      setSearchQuery("");
    } catch {
      toast({ message: "Couldn't save the tag", kind: "failed" });
    } finally {
      creating.current = false;
    }
  };

  const handleToggle = (tagId: string) => {
    if (selectedTagIds.includes(tagId)) onSelectedTagIdsChange(selectedTagIds.filter((id) => id !== tagId));
    else if (!hasReachedLimit) onSelectedTagIdsChange([...selectedTagIds, tagId]);
  };

  const itemClass = cn(
    "min-h-10 gap-3 rounded-xl! px-2.5 max-sm:min-h-[46px] max-sm:text-base [&>svg:last-child]:hidden",
    // The row Enter would pick. On a phone nothing says so until you type, and it looks chosen.
    !newName && "max-sm:data-selected:bg-transparent",
  );

  return (
    <Command filter={byName} label="Tags" className="bg-transparent p-0 [&_[data-slot=command-input-wrapper]]:p-0 max-sm:[&_[data-slot=input-group]]:h-[50px]!">
      <CommandInput
        aria-label={allowCreate ? "Find or add a tag" : "Find a tag"}
        placeholder={allowCreate ? "Find or add a tag" : "Find a tag"}
        maxLength={TAG_NAME_MAX}
        className="max-sm:text-base"
        value={searchQuery}
        onValueChange={setSearchQuery}
      />
      <CommandList className="mt-2 max-h-[min(340px,45dvh)]">
        {canCreate ? null : (
          <CommandEmpty className="text-muted-foreground">{isNew ? "Tag limit reached." : "No tags found."}</CommandEmpty>
        )}
        <CommandGroup className="p-0">
          {allTags.map((tag) => {
            const isSelected = selectedTagIds.includes(tag.id);
            const count = usage.get(tag.id)?.total ?? 0;

            return (
              <CommandItem
                key={tag.id}
                value={tag.id}
                keywords={[tag.name ?? ""]}
                onSelect={() => handleToggle(tag.id)}
                className={cn(itemClass, hasReachedLimit && !isSelected && "opacity-50")}
              >
                <TagPill tag={tag} size="md" className="shrink" />
                <span className="flex-1 text-[13px] whitespace-nowrap text-muted-foreground">
                  {usageLoading ? null : count > 0 ? `on ${thingCount(count)}` : "not used yet"}
                </span>
                {isSelected ? <span className="sr-only">, picked</span> : null}
                <DrawnCheck on={isSelected} className="size-[18px]" strokeWidth={2.6} />
              </CommandItem>
            );
          })}
        </CommandGroup>
        {canCreate ? (
          <CommandGroup forceMount className="p-0">
            <CommandItem forceMount value={CREATE} onSelect={() => void handleCreate()} className={itemClass}>
              <Plus className="size-[18px]" aria-hidden />
              <span className="min-w-0 truncate">Create “{newName}”</span>
            </CommandItem>
          </CommandGroup>
        ) : null}
      </CommandList>
    </Command>
  );
}
