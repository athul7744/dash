"use client";

/**
 * `taskEmbed` — a task from the Tasks app, as its own card in a note. It holds only the
 * task's id: what is changed here is changed there.
 * How it is stored: `lib/notes/editor/task-embed.ts`.
 */

import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { useQuery } from "@powersync/react";
import { AnimatePresence } from "motion/react";

import { TaskCard } from "@/components/tasks/TaskCard";
import { useEntityTags } from "@/hooks/use-entity-tags";
import { stripRefs } from "@/lib/links/tokens";
import { BLOCK_CONTENT_GROUP } from "@/lib/notes/editor/block-schema";
import { TASK_EMBED_NODE_TYPE } from "@/lib/notes/editor/task-embed";
import type { Task } from "@/lib/powersync/AppSchema";

export function TaskEmbedCard({ taskId, label }: { taskId: string; label: string }) {
  const { data = [], isLoading } = useQuery<Task>("SELECT * FROM tasks WHERE id = ? OR parent_id = ?", [taskId, taskId]);
  const tagIds = useEntityTags([taskId]).get(taskId);
  const task = data.find((row) => row.id === taskId);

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
      <TaskCard key={taskId} task={task} subtasks={data.filter((row) => row.parent_id === taskId)} tagIds={tagIds} showLinks={false} />
    </AnimatePresence>
  );
}

function TaskEmbedView({ node }: ReactNodeViewProps) {
  return (
    <NodeViewWrapper className="note-task-embed font-sans" data-app="tasks" contentEditable={false}>
      <TaskEmbedCard taskId={String(node.attrs.taskId ?? "")} label={String(node.attrs.label ?? "")} />
    </NodeViewWrapper>
  );
}

export const TaskEmbedNode = Node.create({
  name: TASK_EMBED_NODE_TYPE,
  group: BLOCK_CONTENT_GROUP,
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return { taskId: { default: "" }, label: { default: "" } };
  },

  parseHTML() {
    return [
      {
        tag: "div[data-task-embed]",
        getAttrs: (element) => ({ taskId: element.getAttribute("data-task-embed") ?? "", label: element.textContent ?? "" }),
      },
    ];
  },

  renderHTML({ node }) {
    return ["div", mergeAttributes({ "data-task-embed": node.attrs.taskId }), node.attrs.label || "Untitled task"];
  },

  renderText({ node }) {
    return node.attrs.label;
  },

  addNodeView() {
    return ReactNodeViewRenderer(TaskEmbedView);
  },
});
