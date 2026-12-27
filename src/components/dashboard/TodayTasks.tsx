"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@powersync/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, Plus } from "lucide-react";
import { v4 as uuidv4 } from "uuid";

import { useToast } from "@/components/toast/ToastProvider";
import { useCompletedToast } from "@/hooks/use-completed-toast";
import type { Task } from "@/lib/powersync/AppSchema";
import { db } from "@/lib/powersync/db";
import { getCurrentUserId } from "@/lib/shared/auth";
import { stripRefs } from "@/lib/links/tokens";
import { DURATION, EASE } from "@/lib/shared/motion";
import { cn } from "@/lib/shared/utils";
import { logger } from "@/lib/shared/logger";
import { getDueDateInfo, setTaskState } from "@/lib/tasks/tasks";
import { logLinkedEvents, recordTaskState, trackTaskCompletion } from "@/lib/tasks/undo-state";
import { haptic } from "@/lib/shared/haptics";

import { TaskBones } from "./DashBones";
import { DASH_LINK, DashSection } from "./DashSection";

type TaskRow = Task & { id: string };

const MAX_VISIBLE = 5;

export function TodayTasks() {
  const reduce = useReducedMotion();
  const { toast } = useToast();
  const completedToast = useCompletedToast();
  // Pending, top-level, dated tasks — bucketed in JS via getDueDateInfo so the
  // labels match the Tasks page exactly (local-midnight comparison avoids the
  // ISO/UTC off-by-one a raw SQL date() filter would introduce).
  const { data: dated = [], isLoading } = useQuery<TaskRow>(
    `SELECT * FROM tasks
     WHERE state = 'pending' AND parent_id IS NULL
       AND due_date IS NOT NULL AND due_date != ''
     ORDER BY due_date ASC`,
  );

  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());
  const [title, setTitle] = useState("");

  const { due, upcomingCount } = useMemo(() => {
    const overdue: TaskRow[] = [];
    const today: TaskRow[] = [];
    let upcoming = 0;
    for (const task of dated) {
      if (completedIds.has(task.id)) continue;
      const { when } = getDueDateInfo(task.due_date ? new Date(task.due_date) : undefined);
      if (when === "overdue") overdue.push(task);
      else if (when === "today") today.push(task);
      else upcoming += 1;
    }
    return { due: [...overdue, ...today], upcomingCount: upcoming };
  }, [dated, completedIds]);

  const visible = due.slice(0, MAX_VISIBLE);
  const hidden = due.length - visible.length;

  const showAgain = (id: string) =>
    setCompletedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });

  const complete = (task: TaskRow) => {
    haptic();
    setCompletedIds((prev) => new Set(prev).add(task.id));
    const undo = db
      .getAll<Task>("SELECT * FROM tasks WHERE parent_id = ?", [task.id])
      .then((subtasks) => {
        const before = [task, ...subtasks].map((t) => recordTaskState(t));
        const takeBack = trackTaskCompletion(task.id, before, logLinkedEvents(task.title));
        for (const { id, state } of before) if (state !== "completed") setTaskState(id, "completed");
        return takeBack;
      });
    undo.catch((error) => {
      logger.error("Failed to complete a task", error);
      showAgain(task.id);
    });
    completedToast(task.title, () => {
      showAgain(task.id);
      undo.then((run) => run()).catch((error) => logger.error("Failed to undo completing a task", error));
    });
  };

  const addTask = async (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    const value = title.trim();
    if (!value) return;
    setTitle("");
    const userId = await getCurrentUserId();
    const now = new Date().toISOString();
    await db.execute(
      `INSERT INTO tasks (id, user_id, title, priority, link, state, due_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
      [uuidv4(), userId, value, "medium", null, null, now, now],
    );
    // It has no due date, so it won't show up in this list: say where it went.
    toast({ message: "Task added", kind: "done" });
  };

  return (
    <DashSection
      app="tasks"
      id="today-tasks"
      label="Today's tasks"
      action={
        upcomingCount > 0 ? (
          <Link href="/tasks" className={cn(DASH_LINK, "-my-3.5")}>
            <span>
              <span className="tabular-nums">{upcomingCount}</span> upcoming
            </span>
            <ArrowRight aria-hidden />
          </Link>
        ) : null
      }
    >
      <div className="mt-2.5 -ml-2.5">
        {isLoading ? (
          <TaskBones />
        ) : due.length === 0 ? (
          <p className="flex h-12 items-center pl-2.5 font-serif text-[17px] text-foreground/75">Nothing due today.</p>
        ) : (
          <ul>
            <AnimatePresence initial={false}>
              {visible.map((task) => {
                const info = getDueDateInfo(task.due_date ? new Date(task.due_date) : undefined);
                return (
                  <motion.li
                    key={task.id}
                    layout={!reduce}
                    initial={reduce ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduce ? { opacity: 0 } : { opacity: 0, x: 8 }}
                    transition={{ duration: DURATION.base, ease: EASE.standard }}
                    className="flex items-center"
                  >
                    <button
                      type="button"
                      onClick={() => complete(task)}
                      aria-label="Mark complete"
                      className="group grid h-12 w-11 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="size-6 rounded-full border-2 border-app/70 transition-colors group-hover:border-emerald-500 group-hover:bg-emerald-500/20" />
                    </button>
                    <Link
                      href="/tasks"
                      className="ml-1 flex min-h-12 min-w-0 flex-1 items-center rounded-lg text-[17px] font-medium text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="truncate">{stripRefs(task.title || "") || "Untitled task"}</span>
                    </Link>
                    <span className={cn("ml-2 shrink-0 rounded-full px-2.5 py-1 text-xs", info.bg, info.text)}>{info.label}</span>
                  </motion.li>
                );
              })}
              {hidden > 0 ? (
                <li key="more" className="py-2 pl-12 text-sm text-foreground/75">
                  +{hidden} more due
                </li>
              ) : null}
            </AnimatePresence>
          </ul>
        )}

        <label className="flex h-12 items-center gap-[15px] pl-3">
          <Plus className="size-5 shrink-0 text-app" strokeWidth={2.2} aria-hidden />
          <input
            id="dashboard-quick-add"
            aria-label="Add a task"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={addTask}
            enterKeyHint="done"
            placeholder="Add a task…"
            className="h-full min-w-0 flex-1 bg-transparent text-[17px] text-foreground outline-none placeholder:text-foreground/70"
          />
        </label>
      </div>
    </DashSection>
  );
}
