"use client";

import { useState } from "react";
import { Plus, type LucideIcon } from "lucide-react";

import { EDITOR_MENU_HEADING, EDITOR_MENU_ITEM } from "./menu-position";

const MOST_SHOWN = 6;

export interface PickItem {
  id: string;
  title: string;
  /** A date, a site: what tells it from others. */
  detail?: { text: string; className?: string };
}

/** Which item goes in the note: a new one, written here, or one of `items`, already in `app`. */
export function PickPrompt<T extends PickItem>({ text, onText, canCreate, items, onCreate, onPick, busy, icon: Icon, app, placeholder, label, inputMode }: {
  text: string;
  onText: (text: string) => void;
  canCreate: boolean;
  /** What matches `text`. */
  items: readonly T[];
  onCreate: (text: string) => void;
  onPick: (item: T) => void;
  busy: boolean;
  icon: LucideIcon;
  app: string;
  placeholder: string;
  label: string;
  /** "url" for addresses: a phone's keyboard then adds no capitals, and no space after a dot. */
  inputMode?: "url";
}) {
  const [index, setIndex] = useState(0);
  const found = items.slice(0, MOST_SHOWN);
  const choices = [...(canCreate ? [() => onCreate(text.trim())] : []), ...found.map((item) => () => onPick(item))];
  const chosen = Math.min(index, choices.length - 1);
  const first = canCreate ? 1 : 0;

  const row = (at: number) => ({
    type: "button" as const,
    disabled: busy,
    onMouseEnter: () => setIndex(at),
    onClick: choices[at],
    className: `${EDITOR_MENU_ITEM} ${at === chosen ? "bg-accent" : ""}`,
  });

  return (
    <>
      <input
        autoFocus
        value={text}
        disabled={busy}
        onChange={(event) => {
          onText(event.target.value);
          setIndex(0);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter") {
            event.preventDefault();
            choices[chosen]?.();
          } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (choices.length > 0) setIndex((chosen + (event.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length);
          }
        }}
        enterKeyHint="done"
        inputMode={inputMode}
        autoCapitalize={inputMode && "none"}
        placeholder={placeholder}
        aria-label={label}
        className="h-11 w-full rounded-full border border-input bg-field px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 sm:h-9 sm:text-sm"
      />
      {canCreate ? (
        <button {...row(0)} className={`${row(0).className} mt-1.5`}>
          <Plus className="size-4 shrink-0 text-app" aria-hidden />
          <span className="min-w-0 flex-1 truncate font-medium">{busy ? "Adding…" : `Add “${text.trim()}”`}</span>
        </button>
      ) : null}
      {found.length > 0 ? <div className={EDITOR_MENU_HEADING}>In {app}</div> : null}
      {found.map((item, i) => (
        <button key={item.id} {...row(first + i)}>
          <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
          {item.detail ? <span className={`max-w-28 shrink-0 truncate text-xs ${item.detail.className ?? "text-muted-foreground"}`}>{item.detail.text}</span> : null}
        </button>
      ))}
    </>
  );
}
