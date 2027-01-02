"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Link2, MapPin, Ruler } from "lucide-react";
import { v4 as uuidv4 } from "uuid";

import { ScheduleFields } from "@/components/events/ScheduleFields";
import { FormHead } from "@/components/shell/FormHead";
import { FormTagsRow } from "@/components/tags/FormTagsRow";
import { PlainTagPills } from "@/components/tags/TagPill";
import { RemindFields } from "@/components/tasks/RemindFields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { FORM_HEADLINE, FORM_ICON, FORM_INPUT, FORM_ROW, FORM_SUBMIT, FORM_TITLE } from "@/components/ui/form-rows";
import { createEvent } from "@/lib/events/events";
import type { EventSchedule } from "@/lib/events/schedule";
import type { RemindPlan } from "@/lib/tasks/remind-plan";
import { normalizeUrl } from "@/lib/tasks/tasks";

interface NewEventDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  placeSuggestions: string[];
}

/** Names an event, with how it repeats, where, a link and tags, then opens it. Nothing is written until it has a name. */
export function NewEventDialog({ open, onOpenChange, placeSuggestions }: NewEventDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-app="events" className="gap-0 sm:max-w-md">
        <EventForm placeSuggestions={placeSuggestions} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** Its own component, so each opening starts blank. */
function EventForm({ placeSuggestions, onClose }: { placeSuggestions: string[]; onClose: () => void }) {
  const router = useRouter();
  const placeListId = useId();
  const [title, setTitle] = useState("");
  const [schedule, setSchedule] = useState<EventSchedule | null>(null);
  const [remind, setRemind] = useState<RemindPlan | null>(null);
  const [defaultPlace, setDefaultPlace] = useState("");
  const [link, setLink] = useState("");
  const [unit, setUnit] = useState("");
  const [tags, setTags] = useState<string[]>([]);

  const create = () => {
    if (!title.trim()) return;
    // The id is made here so the event's page can open ahead of the write.
    const id = uuidv4();
    onClose();
    router.push(`/events/${id}`);
    void createEvent({ id, title, schedule, remind: schedule && remind, defaultPlace, unit, link: normalizeUrl(link), tags });
  };

  return (
    // A tag that opened its page from here would lose what hasn't been saved.
    <PlainTagPills value>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
      >
        <FormHead mark={CalendarClock} title={<DialogTitle className={FORM_TITLE}>New event</DialogTitle>}>
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={250}
            aria-label="Event name"
            placeholder="Haircut, car service…"
            className={FORM_HEADLINE}
          />
        </FormHead>

        <div className="py-2">
          <ScheduleFields value={schedule} onChange={setSchedule} onClear={() => setSchedule(null)} />
          {schedule ? <RemindFields label="Remind me of its tasks" plan={remind} onChange={setRemind} /> : null}
          <div className={FORM_ROW}>
            <MapPin className={FORM_ICON} aria-hidden />
            <input value={defaultPlace} onChange={(e) => setDefaultPlace(e.target.value)} list={placeListId} aria-label="Usual place" placeholder="Where, usually? (optional)" className={FORM_INPUT} />
            <datalist id={placeListId}>
              {placeSuggestions.map((place) => (
                <option key={place} value={place} />
              ))}
            </datalist>
          </div>
          <div className={FORM_ROW}>
            <Link2 className={FORM_ICON} aria-hidden />
            <input value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" aria-label="Link" placeholder="Link (optional)" className={FORM_INPUT} />
          </div>
          <div className={FORM_ROW}>
            <Ruler className={FORM_ICON} aria-hidden />
            <input value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={12} aria-label="Measured in" placeholder="Measured in, such as ₹ or km (optional)" className={FORM_INPUT} />
          </div>
          <FormTagsRow tagIds={tags} onChange={setTags} />
        </div>

        <Button type="submit" disabled={!title.trim()} className={FORM_SUBMIT}>Create event</Button>
      </form>
    </PlainTagPills>
  );
}
