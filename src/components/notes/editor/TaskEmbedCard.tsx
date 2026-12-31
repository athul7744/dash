"use client";

import { useQuery } from "@powersync/react";
import { AnimatePresence } from "motion/react";

import { TaskCard } from "@/components/tasks/TaskCard";
import { useEntityTags } from "@/hooks/use-entity-tags";
import { stripRefs } from "@/lib/links/tokens";
import type { EntityEmbedAttrs } from "@/lib/notes/editor/entity-embed";
import type { Task } from "@/lib/powersync/AppSchema";

export function TaskEmbedCard({ id, label }: EntityEmbedAttrs) {
  const { data = [], isLoading } = useQuery<Task>("SELECT * FROM tasks WHERE id = ? OR parent_id = ?", [id, id]);
  const tagIds = useEntityTags([id]).get(id);
  const task = data.find((row) => row.id === id);

  if (!task) {
    return (
      <div className="flex min-h-[92px] items-center gap-3 rounded-[18px] border border-border bg-card px-4 text-[17px] text-muted-foreground">
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{stripRefs(label) || "Untitled task"}</span>
        {isLoading ? null : <span className="shrink-0 text-[13px]">Deleted</span>}
      </div>
    );
  }
  return (
    // The card is part of the page: it doesn't fade in each time the note opens.
    <AnimatePresence initial={false}>
      <TaskCard key={id} task={task} subtasks={data.filter((row) => row.parent_id === id)} tagIds={tagIds} showLinks={false} />
    </AnimatePresence>
  );
}
