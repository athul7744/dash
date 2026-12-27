"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { v4 as uuidv4 } from "uuid";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createEvent } from "@/lib/events/events";

/** Names an event, then opens it for the rest. Nothing is written until it has a name. */
export function NewEventDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>New event</DialogTitle>
        <NameForm onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function NameForm({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState("");

  const create = () => {
    if (!title.trim()) return;
    // The id is made here so the event's page can open ahead of the write.
    const id = uuidv4();
    onClose();
    router.push(`/events/${id}`);
    void createEvent({ id, title });
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        create();
      }}
    >
      <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={250} aria-label="Event name" placeholder="Haircut, car service, call home…" />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={!title.trim()}>Create</Button>
      </DialogFooter>
    </form>
  );
}
