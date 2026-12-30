"use client";

import { useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";

import { SpriteIcon } from "@/components/notes/SpriteIcon";
import { TagPill } from "@/components/tags/TagPill";
import type { NoteTag } from "@/components/notes/page/types";
import { Button } from "@/components/ui/button";
import { SHEET_SUBMIT } from "@/components/ui/form-rows";
import { PasswordInput } from "@/components/ui/password-input";
import { unlockKeys, WrongPasswordError } from "@/lib/encryption/keys";
import { openSession, sessionKeys } from "@/lib/encryption/session";
import { NOTE_KEYS } from "@/lib/notes/locked/content";
import type { OpenProblem } from "@/lib/notes/locked/open-note";
import { logger as log } from "@/lib/shared/logger";

import { ForgotPassword } from "./LockDialog";

const PROBLEMS: Record<OpenProblem, string> = {
  missing: "The text of this note isn't on this device yet. It opens once it has synced.",
  "other-password": "This note was locked with another password, on another device. Enter that one.",
  damaged: "This note's text is damaged and can't be opened.",
  newer: "A newer version of Dash locked this note. Update Dash to open it.",
};

/** What a locked note shows until it is opened: what is readable anyway, and the way in. */
export function LockedNoteGate({ title, emoji, tags, isOpening, problem, onForgot }: { title: string; emoji: string | null; tags: NoteTag[]; isOpening: boolean; problem: OpenProblem | null; onForgot: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  const needsPassword = problem === null || problem === "other-password";

  useEffect(() => {
    if (!sessionKeys(NOTE_KEYS)) field.current?.focus();
  }, []);

  const unlock = async () => {
    if (busy || !password) return;
    setBusy(true);
    setError(null);
    try {
      const found = await unlockKeys(NOTE_KEYS, password);
      // Notes locked on two devices apart can have two passwords, so the last keys stay.
      const keys = new Map([...(sessionKeys(NOTE_KEYS) ?? []), ...found]);
      setPassword("");
      openSession(NOTE_KEYS, keys);
    } catch (reason) {
      setError(reason instanceof WrongPasswordError ? "That password doesn't open it." : "Couldn't open it. Try again.");
      if (!(reason instanceof WrongPasswordError)) log.error("Unlocking failed", reason);
      field.current?.select();
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="note-arrive min-w-0 px-5 pt-3 sm:px-0 sm:pt-5">
      {/* As in the open note, so the title stays put when it opens. */}
      {emoji ? (
        <div className="mb-1 -ml-1 w-fit p-1">
          <SpriteIcon name={emoji} size={44} className="sm:hidden" />
          <SpriteIcon name={emoji} size={56} className="max-sm:hidden" />
        </div>
      ) : null}
      <h1 className="font-heading text-[38px] leading-[1.08] font-bold tracking-tight [overflow-wrap:anywhere] sm:text-[50px]">
        {title}
        <span className="text-app">.</span>
      </h1>
      {tags.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <TagPill key={tag.id} tag={tag} size="md" />
          ))}
        </div>
      ) : null}

      <section aria-label="Locked" className="mt-7 max-w-[420px] rounded-[18px] border border-border bg-card p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-app-tint text-app">
            <Lock className="size-5" aria-hidden />
          </span>
          <p className="font-heading text-xl font-bold">{isOpening ? "Opening…" : "This note is locked"}</p>
        </div>
        {problem ? <p className="mt-3 text-[15px] text-muted-foreground">{PROBLEMS[problem]}</p> : null}
        {needsPassword ? (
          <form
            className="mt-4 flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void unlock();
            }}
          >
            <PasswordInput
              ref={field}
              autoComplete="off"
              aria-label="Password"
              placeholder="Password"
              value={password}
              disabled={isOpening}
              aria-invalid={error ? true : undefined}
              onChange={(event) => {
                setPassword(event.target.value);
                setError(null);
              }}
            />
            {error ? <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p> : null}
            <Button type="submit" disabled={busy || isOpening || !password} className={SHEET_SUBMIT}>
              {busy ? "Unlocking…" : "Unlock"}
            </Button>
            <ForgotPassword disabled={busy || isOpening} onClick={onForgot} />
          </form>
        ) : null}
      </section>
    </article>
  );
}
