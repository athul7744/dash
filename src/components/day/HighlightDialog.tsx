"use client";

import { useState } from "react";
import { format } from "date-fns";
import { AlignLeft, CalendarDays, ChevronDown, Smile, Tags } from "lucide-react";

import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SelectedTagPills } from "@/components/tags/SelectedTagPills";
import { TagSelector } from "@/components/tags/TagSelector";
import { IconPicker } from "@/components/notes/IconPicker";
import { SpriteIcon } from "@/components/notes/SpriteIcon";
import { useToast } from "@/components/toast/ToastProvider";
import {
  createHighlight,
  highlightDayKey,
  MAX_HIGHLIGHT_TAGS,
  updateHighlight,
  type Highlight,
} from "@/lib/highlights/highlights";
import { useDerivedState } from "@/hooks/use-derived-state";
import { localDayFromKey } from "@/lib/tracker/day-keys";
import { cn } from "@/lib/shared/utils";

const ROW = "flex min-h-13 items-center gap-3 border-t border-border text-base sm:min-h-11 sm:text-sm";
const ICON = "size-[18px] shrink-0 text-muted-foreground";
const TRIGGER =
  "inline-flex h-11 min-w-0 items-center gap-1.5 rounded-full border border-input bg-field px-4 text-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:h-8 sm:px-3";

interface HighlightDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The day being marked — the default date for a new event. */
  date: Date;
  /** Pass an event to edit it; omit to create one on `date`. */
  event?: Highlight | null;
}

/**
 * Mark or edit a highlight: a title, a day, an icon, its tags and a note.
 *
 * Tags are the event's only classification, and their colours are what it wears
 * everywhere it appears — so the row picks tags with the app's `TagSelector`
 * rather than offering a colour of its own, capped at `MAX_HIGHLIGHT_TAGS`.
 *
 * It wears the year's accent wherever it opens, since that is where highlights
 * gather, and shares the schedule dialog's hairline rows.
 */
export function HighlightDialog({ open, onOpenChange, date, event = null }: HighlightDialogProps) {
  const { toast } = useToast();
  const editing = event !== null;

  // The draft is derived from (open, event, day): reopening — or being pointed at
  // another event — re-seeds it, so a cancelled edit never leaks into the next.
  const draftKey = `${open}|${event?.id ?? "new"}|${highlightDayKey(date)}|${event?.at ?? ""}|${(event?.tagIds ?? []).join(",")}`;
  const [draft, setDraft] = useDerivedState(draftKey, () => ({
    title: event?.title ?? "",
    note: event?.note ?? "",
    tagIds: event?.tagIds ?? [],
    emoji: event?.emoji ?? null,
    day: event?.at ? localDayFromKey(event.at) : date,
  }));
  const { title, note, tagIds, emoji, day } = draft;
  const [isSaving, setIsSaving] = useState(false);

  const canSave = title.trim().length > 0 && !isSaving;

  const save = async () => {
    if (!canSave) return;
    setIsSaving(true);
    try {
      if (editing && event) {
        await updateHighlight(event.id, { at: day, title, note, emoji, tagIds });
      } else {
        await createHighlight({ at: day, title, note, emoji, tagIds });
      }
      onOpenChange(false);
    } catch (error) {
      toast({ kind: "failed", message: error instanceof Error ? error.message : "Couldn't save that highlight." });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-app="year" className="gap-3 sm:max-w-md">
        <DialogTitle>{editing ? "Edit highlight" : "Mark a highlight"}</DialogTitle>

        <div className="min-w-0">
          <input
            autoFocus
            value={title}
            maxLength={120}
            onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void save();
              }
            }}
            placeholder="Something worth remembering"
            aria-label="What happened"
            className="h-14 w-full min-w-0 bg-transparent font-serif text-xl text-foreground outline-none placeholder:text-muted-foreground"
          />

          {/* Day */}
          <div className={ROW}>
            <CalendarDays className={ICON} />
            <span className="shrink-0">Day</span>
            <Popover>
              <PopoverTrigger className={cn(TRIGGER, "ml-auto")} aria-label={`Day: ${format(day, "PPP")}`}>
                {format(day, "d MMM yyyy")}
                <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <Calendar
                  mode="single"
                  selected={day}
                  defaultMonth={day}
                  onSelect={(picked) => {
                    if (picked) setDraft((d) => ({ ...d, day: picked }));
                  }}
                />
              </PopoverContent>
            </Popover>
          </div>

          {/* Icon */}
          <div className={ROW}>
            <Smile className={ICON} />
            <span className="shrink-0">Icon</span>
            <div className="ml-auto flex items-center gap-1">
              <Popover>
                <PopoverTrigger className={TRIGGER} aria-label={emoji ? "Change icon" : "Add an icon"}>
                  {emoji ? <SpriteIcon name={emoji} size={16} /> : <span className="text-muted-foreground">None</span>}
                  <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
                </PopoverTrigger>
                <PopoverContent className="w-auto rounded-2xl p-2" align="end">
                  <IconPicker
                    value={emoji}
                    onSelect={(icon) => setDraft((d) => ({ ...d, emoji: icon }))}
                    onClear={() => setDraft((d) => ({ ...d, emoji: null }))}
                  />
                </PopoverContent>
              </Popover>
              {emoji ? (
                <button
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, emoji: null }))}
                  aria-label="Remove icon"
                  className="h-11 rounded-full px-3 text-sm text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:h-8"
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>

          {/* Tags — the event's only classification, and where its colours come
              from: the pills below wear each tag's own colour. */}
          <div className={cn(ROW, "flex-wrap justify-between gap-y-1 py-1.5")}>
            <span className="flex items-center gap-3">
              <Tags className={ICON} />
              Tags
            </span>
            <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">
              <SelectedTagPills tagIds={tagIds} linked={false} className="justify-end" />
              <TagSelector
                selectedTagIds={tagIds}
                onSelectedTagIdsChange={(next) => setDraft((d) => ({ ...d, tagIds: next }))}
                triggerLabel="Add"
                triggerProps={{ "aria-label": "Add a tag to this highlight" }}
                popoverWidthClassName="w-[220px]"
                showSelectedTags={false}
                maxSelected={MAX_HIGHLIGHT_TAGS}
                align="end"
              />
            </div>
          </div>

          <div className={cn(ROW, "items-start py-3")}>
            <AlignLeft className={cn(ICON, "mt-[3px]")} />
            <span className="shrink-0 leading-6">Note</span>
            <textarea
              value={note}
              rows={2}
              maxLength={500}
              onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
              placeholder="Why it mattered"
              aria-label="Note"
              className="min-w-0 flex-1 resize-none bg-transparent font-serif text-base leading-6 text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={!canSave}>
            {isSaving ? "Saving…" : editing ? "Save" : "Add highlight"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
