"use client";

import { useState } from "react";
import { format } from "date-fns";
import { AlignLeft, CalendarDays, ChevronDown, Flag, Smile } from "lucide-react";

import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Picker, PickerContent, PickerTrigger } from "@/components/ui/picker";
import { FormHead } from "@/components/shell/FormHead";
import { FormTagsRow } from "@/components/tags/FormTagsRow";
import { FORM_HEADLINE, FORM_ICON, FORM_ROW, FORM_SUBMIT, FORM_TITLE } from "@/components/ui/form-rows";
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
 * gather, and is laid out like every other add form.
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
      <DialogContent data-app="year" className="gap-0 sm:max-w-md">
        <FormHead mark={Flag} title={<DialogTitle className={FORM_TITLE}>{editing ? "Edit highlight" : "Mark a highlight"}</DialogTitle>}>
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
            placeholder="Worth remembering…"
            aria-label="What happened"
            className={FORM_HEADLINE}
          />
        </FormHead>

        <div className="min-w-0 py-2">
          {/* Day */}
          <div className={FORM_ROW}>
            <CalendarDays className={FORM_ICON} />
            <span className="shrink-0">Day</span>
            <Picker>
              <PickerTrigger className={cn(TRIGGER, "ml-auto")} aria-label={`Day: ${format(day, "PPP")}`}>
                {format(day, "d MMM yyyy")}
                <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
              </PickerTrigger>
              <PickerContent title="Day" data-app="year" className="w-auto p-0" align="end">
                <Calendar
                  mode="single"
                  selected={day}
                  defaultMonth={day}
                  onSelect={(picked) => {
                    if (picked) setDraft((d) => ({ ...d, day: picked }));
                  }}
                />
              </PickerContent>
            </Picker>
          </div>

          {/* Icon */}
          <div className={FORM_ROW}>
            <Smile className={FORM_ICON} />
            <span className="shrink-0">Icon</span>
            <div className="ml-auto flex items-center gap-1">
              <Picker>
                <PickerTrigger className={TRIGGER} aria-label={emoji ? "Change icon" : "Add an icon"}>
                  {emoji ? <SpriteIcon name={emoji} size={16} /> : <span className="text-muted-foreground">None</span>}
                  <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
                </PickerTrigger>
                <PickerContent title="Icon" data-app="year" className="w-auto p-2" align="end">
                  <IconPicker
                    value={emoji}
                    onSelect={(icon) => setDraft((d) => ({ ...d, emoji: icon }))}
                    onClear={() => setDraft((d) => ({ ...d, emoji: null }))}
                  />
                </PickerContent>
              </Picker>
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

          {/* Its only classification, and where its colours come from. */}
          <FormTagsRow tagIds={tagIds} onChange={(next) => setDraft((d) => ({ ...d, tagIds: next }))} maxSelected={MAX_HIGHLIGHT_TAGS} />

          <div className={cn(FORM_ROW, "items-start py-3")}>
            <AlignLeft className={cn(FORM_ICON, "mt-[3px]")} />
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

        <Button onClick={() => void save()} disabled={!canSave} className={FORM_SUBMIT}>
          {isSaving ? "Saving…" : editing ? "Save" : "Add highlight"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
