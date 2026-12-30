"use client";

import { useState } from "react";
import { useQuery } from "@powersync/react";
import { ListTodo, Plus } from "lucide-react";

import { stripRefs } from "@/lib/links/tokens";
import { getDueDateInfo } from "@/lib/tasks/tasks";

import { EDITOR_MENU_HEADING, EDITOR_MENU_ITEM } from "./menu-position";

const MOST_SHOWN = 6;

/** Which task goes in the note: a new one, named here, or one that is already in Tasks. */
export function TaskPrompt({ busy, onCreate, onPick }: { busy: boolean; onCreate: (title: string) => void; onPick: (task: { id: string; title: string }) => void }) {
  const [text, setText] = useState("");
  const [index, setIndex] = useState(0);
  const { data: open = [] } = useQuery<{ id: string; title: string | null; due_date: string | null }>(
    "SELECT id, title, due_date FROM tasks WHERE state = 'pending' AND parent_id IS NULL ORDER BY updated_at DESC",
  );

  const title = text.trim();
  const wanted = title.toLocaleLowerCase();
  const found = open
    .map((task) => ({ ...task, title: stripRefs(task.title ?? "") || "Untitled task" }))
    .filter((task) => task.title.toLocaleLowerCase().includes(wanted))
    .slice(0, MOST_SHOWN)
    .map((task) => ({ id: task.id, title: task.title, due: getDueDateInfo(task.due_date ? new Date(task.due_date) : undefined) }));
  const choices = [...(title ? [() => onCreate(title)] : []), ...found.map((task) => () => onPick(task))];
  const chosen = Math.min(index, choices.length - 1);
  const first = title ? 1 : 0;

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
          setText(event.target.value);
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
        placeholder="Write a new task, or find one…"
        aria-label="Task to show in this note"
        className="h-11 w-full rounded-full border border-input bg-field px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 sm:h-9 sm:text-sm"
      />
      {title ? (
        <button {...row(0)} className={`${row(0).className} mt-1.5`}>
          <Plus className="size-4 shrink-0 text-app" aria-hidden />
          <span className="min-w-0 flex-1 truncate font-medium">Add “{title}”</span>
        </button>
      ) : null}
      {found.length > 0 ? <div className={EDITOR_MENU_HEADING}>In Tasks</div> : null}
      {found.map((task, i) => (
        <button key={task.id} {...row(first + i)}>
          <ListTodo className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 flex-1 truncate font-medium">{task.title}</span>
          {task.due.show ? <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${task.due.bg} ${task.due.text}`}>{task.due.label}</span> : null}
        </button>
      ))}
    </>
  );
}
