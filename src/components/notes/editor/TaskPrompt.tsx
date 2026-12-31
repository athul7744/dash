"use client";

import { useState } from "react";
import { useQuery } from "@powersync/react";
import { ListTodo } from "lucide-react";

import { stripRefs } from "@/lib/links/tokens";
import { getDueDateInfo } from "@/lib/tasks/tasks";

import { PickPrompt } from "./PickPrompt";

/** Which task goes in the note: a new one, named here, or one that is already in Tasks. */
export function TaskPrompt({ busy, onCreate, onPick }: { busy: boolean; onCreate: (title: string) => void; onPick: (task: { id: string; title: string }) => void }) {
  const [text, setText] = useState("");
  const { data: open = [] } = useQuery<{ id: string; title: string | null; due_date: string | null }>(
    "SELECT id, title, due_date FROM tasks WHERE state = 'pending' AND parent_id IS NULL ORDER BY updated_at DESC",
  );
  const wanted = text.trim().toLocaleLowerCase();
  const found = open
    .map((task) => {
      const due = getDueDateInfo(task.due_date ? new Date(task.due_date) : undefined);
      return {
        id: task.id,
        title: stripRefs(task.title ?? "") || "Untitled task",
        detail: due.show ? { text: due.label, className: `rounded-full px-2 py-0.5 ${due.bg} ${due.text}` } : undefined,
      };
    })
    .filter((task) => task.title.toLocaleLowerCase().includes(wanted));

  return (
    <PickPrompt
      text={text} onText={setText} canCreate={Boolean(wanted)} items={found} onCreate={onCreate} onPick={onPick} busy={busy}
      icon={ListTodo} app="Tasks" placeholder="Write a new task, or find one…" label="Task to show in this note"
    />
  );
}
