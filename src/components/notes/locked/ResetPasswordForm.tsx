"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { SHEET_DELETE } from "@/components/ui/form-rows";
import { forgottenNotes, resetPassword } from "@/lib/notes/locked/reset";
import { logger as log } from "@/lib/shared/logger";

/** What a forgotten password costs, note by note, and the button that pays it. */
export function ResetPasswordForm({ busy, setBusy, onClose, onReset }: { busy: boolean; setBusy: (busy: boolean) => void; onClose: () => void; onReset: () => void }) {
  const [notes, setNotes] = useState<{ id: string; title: string | null }[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let left = false;
    forgottenNotes()
      .then((found) => !left && setNotes(found))
      .catch((reason) => {
        log.error("Couldn't list the locked notes", reason);
        if (!left) setError(true);
      });
    return () => {
      left = true;
    };
  }, []);

  const reset = async () => {
    if (busy || !notes) return;
    setBusy(true);
    setError(false);
    try {
      await resetPassword(notes);
      onReset();
    } catch (reason) {
      log.error("Resetting the password failed", reason);
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const count = notes?.length ?? 0;
  const these = count === 1 ? "this note" : `these ${count} notes`;
  return (
    <div className="flex flex-col gap-4">
      <DialogTitle>Reset password</DialogTitle>
      <DialogDescription>
        {notes && count === 0
          ? "Dash can't get it back. No note is locked with it now, so a reset deletes nothing."
          : `Dash can't get it back, and no one can open ${notes ? these : "your locked notes"} without it. You can delete ${count === 1 ? "it" : "them"} and set a new password.`}
      </DialogDescription>
      {count > 0 ? (
        <ul aria-label="Notes to delete" className="max-h-[min(220px,35dvh)] overflow-y-auto rounded-[18px] border border-border bg-field px-4 py-2 text-[15px]">
          {notes!.map((note) => (
            <li key={note.id} className="truncate py-1.5">{note.title || "Untitled"}</li>
          ))}
        </ul>
      ) : null}
      {count > 0 ? <p className="text-sm font-semibold">This can&apos;t be undone, and it deletes {count === 1 ? "the note" : "them"} on all your devices. A backup made before a note was locked still has its text.</p> : null}
      {error ? <p role="alert" className="text-sm text-red-700 dark:text-red-300">That didn&apos;t work. Try again.</p> : null}
      <div className="flex flex-col gap-2.5 sm:flex-row-reverse">
        <Button variant={count > 0 ? "destructive" : "default"} disabled={busy || !notes} onClick={() => void reset()} className={SHEET_DELETE}>
          {busy ? "Deleting…" : count === 0 ? "Reset password" : count === 1 ? "Delete 1 note and reset" : `Delete ${count} notes and reset`}
        </Button>
        <Button variant="outline" disabled={busy} onClick={onClose} className={SHEET_DELETE}>{count === 0 ? "Cancel" : count === 1 ? "Keep it" : "Keep them"}</Button>
      </div>
    </div>
  );
}
