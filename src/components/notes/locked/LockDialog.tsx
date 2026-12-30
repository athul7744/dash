"use client";

import { useEffect, useState } from "react";

import { DrawnCheck } from "@/components/motion/DrawnCheck";
import { useToast } from "@/components/toast/ToastProvider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { SHEET_SUBMIT } from "@/components/ui/form-rows";
import { PasswordInput } from "@/components/ui/password-input";
import { changePassword, createKey, hasKeys, unlockKeys, WrongPasswordError } from "@/lib/encryption/keys";
import { openSession, sessionKeys } from "@/lib/encryption/session";
import { flushAllBlockDocumentPersisters } from "@/lib/notes/editor/block-persister";
import { NOTE_KEYS } from "@/lib/notes/locked/content";
import { lockNote, LockProblem, removeLock } from "@/lib/notes/locked/lock";
import { flushLockedNotes, type LockedNote } from "@/lib/notes/locked/open-note";
import { ServerOutdatedError } from "@/lib/powersync/server-tables";
import { logger as log } from "@/lib/shared/logger";
import { cn } from "@/lib/shared/utils";

import { ResetPasswordForm } from "./ResetPasswordForm";

export type LockTask = "lock" | "remove" | "password" | "other" | "reset";
type FormTask = Exclude<LockTask, "reset">;

const PASSWORD_MIN = 8;

const TITLES: Record<FormTask, string> = { lock: "Lock this note", remove: "Remove the lock", password: "Change password", other: "Enter the other password" };
const BUTTONS: Record<FormTask, [string, string]> = {
  lock: ["Lock note", "Locking…"],
  remove: ["Remove lock", "Removing…"],
  password: ["Change password", "Changing…"],
  other: ["Unlock", "Unlocking…"],
};

/** Locks a note, takes its lock off, or changes or resets the password all locked notes share. */
export function LockDialog({ task, pageId, note, onClose, onForgot, onReset }: { task: LockTask | null; pageId: string; note: LockedNote | null; onClose: () => void; onForgot: () => void; onReset: () => void }) {
  // What it shows outlives `task` until it has closed.
  const [shown, setShown] = useState(task);
  if (task && task !== shown) setShown(task);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={task !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      onOpenChangeComplete={(open) => {
        if (!open) setShown(null);
      }}
    >
      <DialogContent data-app="notes" className="sm:max-w-md">
        {shown === "reset" ? (
          <ResetPasswordForm busy={busy} setBusy={setBusy} onClose={onClose} onReset={onReset} />
        ) : shown ? (
          <LockForm task={shown} pageId={pageId} note={note} busy={busy} setBusy={setBusy} onClose={onClose} onForgot={onForgot} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function LockForm({ task, pageId, note, busy, setBusy, onClose, onForgot }: { task: FormTask; pageId: string; note: LockedNote | null; busy: boolean; setBusy: (busy: boolean) => void; onClose: () => void; onForgot: () => void }) {
  const { toast } = useToast();
  const [isFirst, setIsFirst] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let left = false;
    void hasKeys(NOTE_KEYS).then((has) => !left && setIsFirst(!has));
    return () => {
      left = true;
    };
  }, []);

  const asksOld = task === "password" || task === "other" || (task === "lock" && isFirst === false);
  const asksNew = task === "password" || (task === "lock" && isFirst === true);

  const rules: [string, boolean][] = [
    [`At least ${PASSWORD_MIN} characters`, next.length >= PASSWORD_MIN],
    ["Both are the same", next !== "" && next === again],
  ];

  const run = async () => {
    if (busy || isFirst === null) return;
    setBusy(true);
    setError(null);
    try {
      if (task === "password") {
        await changePassword(NOTE_KEYS, password, next);
        toast({ message: "Password changed" });
      } else if (task === "other") {
        const found = await unlockKeys(NOTE_KEYS, password);
        // New keys open the note afresh, so what was typed is saved first.
        await flushAllBlockDocumentPersisters();
        await flushLockedNotes();
        openSession(NOTE_KEYS, new Map([...(sessionKeys(NOTE_KEYS) ?? []), ...found]));
      } else if (task === "remove") {
        // It shut while this was open: after five idle minutes, or when Dash was hidden.
        if (!note) return setError("The note locked itself again. Unlock it, then remove the lock.");
        await removeLock(note);
        toast({ message: "Lock removed" });
      } else {
        const key = isFirst ? await createKey(NOTE_KEYS, next) : firstOf(await unlockKeys(NOTE_KEYS, password));
        // A failure from here on must not ask for a first password again.
        setIsFirst(false);
        setPassword(isFirst ? next : password);
        const isClean = await lockNote(pageId, key);
        toast(isClean ? { message: "Note locked" } : { message: "Note locked, but old text may still be in this device's database file.", kind: "failed" });
      }
      onClose();
    } catch (reason) {
      if (reason instanceof WrongPasswordError) setError("That password doesn't open your locked notes.");
      else if (reason instanceof LockProblem || reason instanceof ServerOutdatedError) setError(reason.message);
      else {
        log.error("A lock couldn't be changed", reason);
        setError("That didn't work, and nothing changed. Try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  const field = (label: string, value: string, set: (value: string) => void, isNew: boolean, autoFocus = false) => (
    <PasswordInput
      autoComplete={isNew ? "new-password" : "off"}
      aria-label={label}
      placeholder={label}
      autoFocus={autoFocus}
      disabled={busy}
      value={value}
      onChange={(event) => {
        set(event.target.value);
        setError(null);
      }}
    />
  );

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void run();
      }}
    >
      <DialogTitle>{TITLES[task]}</DialogTitle>
      <DialogDescription>
        {task === "lock"
          ? "This hides its text, summary, properties, pictures and files. The title, icon, tags, folder and dates still show."
          : task === "remove"
            ? "It opens without a password again, like your other notes."
            : task === "other"
              ? "Another device locked part of this note with a different password."
              : "All your locked notes share this password."}
      </DialogDescription>
      {task === "lock" ? (
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm">
          <li className="font-semibold">If you forget the password, no one can open your locked notes again.</li>
          <li className="text-muted-foreground">Your Supabase project’s own backups may keep the old text for some days. Tasks in the note still show in Tasks.</li>
        </ul>
      ) : null}
      {asksOld ? field(task === "password" ? "Current password" : task === "other" ? "Other password" : "Password of your locked notes", password, setPassword, false, true) : null}
      {asksNew ? field("New password", next, setNext, true, !asksOld) : null}
      {asksNew ? field("New password again", again, setAgain, true) : null}
      {asksNew ? (
        <ul aria-label="The new password" className="flex flex-wrap gap-x-5 gap-y-1.5 px-1 text-sm">
          {rules.map(([rule, isMet]) => (
            <li key={rule} className={cn("flex items-center gap-2 transition-colors", isMet ? "text-foreground" : "text-muted-foreground")}>
              <span aria-hidden className={cn("grid size-[18px] shrink-0 place-items-center rounded-full border transition-colors", isMet ? "border-app bg-app text-on-app" : "border-muted-foreground/50")}>
                <DrawnCheck on={isMet} className="size-3" strokeWidth={3.2} />
              </span>
              {rule}
              <span className="sr-only">{isMet ? ", done" : ", not yet"}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p> : null}
      <Button
        type="submit"
        disabled={busy || isFirst === null || (asksOld && !password) || (asksNew && rules.some(([, isMet]) => !isMet))}
        className={SHEET_SUBMIT}
      >
        {BUTTONS[task][busy ? 1 : 0]}
      </Button>
      {task === "lock" && asksOld ? <ForgotPassword disabled={busy} onClick={onForgot} /> : null}
    </form>
  );
}

export function ForgotPassword(props: { disabled: boolean; onClick: () => void }) {
  return (
    <Button type="button" variant="ghost" className="h-11 self-center text-[15px] text-muted-foreground sm:h-9 sm:text-sm" {...props}>
      Forgot password?
    </Button>
  );
}

function firstOf(keys: ReadonlyMap<string, CryptoKey>) {
  const [id, key] = keys.entries().next().value!;
  return { id, key };
}
