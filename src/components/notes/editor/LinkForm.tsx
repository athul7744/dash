"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const FIELD = "max-sm:h-11 max-sm:px-4 sm:h-9 sm:text-sm";

/** Changes where a link or a link card goes, and what it says. */
export function LinkForm({
  link,
  textName,
  canSave,
  onSave,
  onCancel,
}: {
  link: { url: string; text: string };
  textName: string;
  canSave: (url: string) => boolean;
  onSave: (link: { url: string; text: string }) => void | Promise<void>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(link);
  const [saving, setSaving] = useState(false);
  const url = draft.url.trim();

  return (
    <form
      noValidate
      className="flex flex-col gap-2 font-sans"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || !canSave(url)) return;
        setSaving(true);
        void Promise.resolve(onSave({ url, text: draft.text.trim() })).finally(() => setSaving(false));
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }}
    >
      <Input value={draft.text} onChange={(event) => setDraft({ ...draft, text: event.target.value })} placeholder={textName} aria-label={textName} disabled={saving} className={FIELD} />
      <Input
        autoFocus
        inputMode="url"
        value={draft.url}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setDraft({ ...draft, url: event.target.value })}
        placeholder="https://…"
        aria-label="Web address"
        disabled={saving}
        className={FIELD}
      />
      <div className="flex justify-end gap-1.5">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving || !canSave(url)}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
