import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Task } from "@/lib/powersync/AppSchema";
import { usePowerSync } from "@powersync/react";
import { differenceInCalendarDays } from "date-fns";
import { Check, Link2, Trash2, CornerDownRight, Undo2, ListPlus, Plus, Tag as TagIcon, Ellipsis } from "lucide-react";
import { DURATION, EASE } from "@/lib/shared/motion";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { v4 as uuidv4 } from "uuid";
import { getCurrentUserId } from "@/lib/shared/auth";
import { useDerivedState } from "@/hooks/use-derived-state";
import { debouncedUpdate, debouncedExecute, flushUpdate, cancelExecute } from "@/lib/shared/debounced-update";
import { readDraft, writeDraft } from "@/lib/shared/draft";
import { cn } from "@/lib/shared/utils";
import { cancelTaskStateWrite, setTaskState, PRIORITY_COLORS, PRIORITY_LEVELS } from "@/lib/tasks/tasks";
import { haptic } from "@/lib/shared/haptics";
import { move, moveEach, ticked } from "@/lib/shared/flourish";
import { DrawnCheck } from "@/components/motion/DrawnCheck";
import { LinkedFrom } from "@/components/links/LinkedFrom";
import { RefField } from "@/components/links/RefField";
import { reconcileEntityRefs } from "@/lib/links/links";
import { setEntityTags, deleteEntityTags } from "@/lib/tags/entity-tags";
import { cascadeOccurrences, purgeEntity } from "@/lib/shared/trash";
import { useTaskTrashToast } from "@/hooks/use-trash-action";
import { useCompletedToast } from "@/hooks/use-completed-toast";
import { useSwipeAction } from "@/hooks/use-swipe-action";
import { useOptimisticTagIds } from "@/hooks/use-entity-tags";
import { stripRefs } from "@/lib/links/tokens";
import { createTask } from "@/lib/tasks/create-task";
import type { RemindPlan } from "@/lib/tasks/remind-plan";
import { asTaskPriority, getDueDateInfo } from "@/lib/tasks/tasks";
import { logLinkedEvents, recordTaskState, restoreTaskStates, trackTaskCompletion } from "@/lib/tasks/undo-state";
import { logger } from "@/lib/shared/logger";
import { deleteSubjectOccurrences } from "@/lib/events/events";
import { RemindButton, RemindPanel, TaskRemindButton, TaskRemindPanel } from "@/components/tasks/RemindButton";
import { TaskMetadataEditor } from "@/components/tasks/TaskMetadataEditor";
import { LinkButton, LinkPanel } from "@/components/tasks/TaskLink";
import { TagSelector } from "@/components/tags/TagSelector";
import { SelectedTagPills } from "@/components/tags/SelectedTagPills";

interface TaskCardProps {
  task: Task;
  subtasks: Task[];
  /** Tag ids from entity_tags (batched by the list); membership's source of truth. */
  tagIds?: string[];
  isNew?: boolean;
  onNewCancel?: () => void;
  /** The draft's row is written; the list shows it from here on. */
  onNewSaved?: () => void;
  /** Off inside a note, which is itself one of the links. */
  showLinks?: boolean;
}

/** A bare icon control on the card: 36px to look at on a phone, 44px to press. */
const TOOL =
  "relative flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-[color,background-color,opacity] after:absolute after:-inset-1 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-sm:size-9";

/** How long a tick is left to be seen: the stroke through the words takes most of it. */
const JUST_DONE_MS = 750;

/** More segments than this are too thin to count, so the bar becomes one piece. */
const MAX_SEGMENTS = 20;

/** The round tick, in a 44px target. */
function CheckButton({ done, label, small, onToggle }: { done: boolean; label: string; small?: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={(event) => {
        ticked(event.currentTarget.firstElementChild, !done);
        onToggle();
      }}
      aria-label={`${done ? "Reopen" : "Complete"} ${label}`}
      aria-pressed={done}
      className="group/check grid size-11 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span
        className={cn(
          "grid place-items-center rounded-full border-2 transition-colors duration-300 ease-out",
          small ? "size-[22px]" : "size-[26px]",
          done ? "border-emerald-500 bg-emerald-500 text-white" : "border-foreground/40 group-hover/check:border-emerald-500",
        )}
      >
        <DrawnCheck on={done} className={small ? "size-[13px]" : "size-4"} />
      </span>
    </button>
  );
}

/** How far along the subtasks are: one segment each, and the count. */
function SubtaskProgress({ done, total, barRef }: { done: number; total: number; barRef: React.Ref<HTMLSpanElement> }) {
  return (
    <div className="flex items-center gap-2.5" role="img" aria-label={`${done} of ${total} subtasks done`}>
      {total <= MAX_SEGMENTS ? (
        <span ref={barRef} className="flex flex-1 gap-[3px]">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={cn("h-2 flex-1 rounded-[3px] transition-colors duration-300", i < done ? "bg-emerald-500" : "bg-foreground/12")} />
          ))}
        </span>
      ) : (
        <span className="h-2 flex-1 overflow-hidden rounded-[3px] bg-foreground/12">
          <span className="block h-full bg-emerald-500 transition-[width] duration-300" style={{ width: `${(done / total) * 100}%` }} />
        </span>
      )}
      <span className="font-heading text-base leading-none font-bold tabular-nums">{done} of {total}</span>
    </div>
  );
}

export function TaskCard({ task, subtasks, tagIds = [], isNew, onNewCancel, onNewSaved, showLinks = true }: TaskCardProps) {
  const db = usePowerSync();
  const persistedTaskState = task.state ?? "pending";
  // Local, editable copies of the persisted fields; each re-syncs when its prop
  // changes (adjust-during-render, so no setState-in-effect). Local edits win
  // until the saved value changes.
  const [title, setTitle] = useDerivedState(task.title, (t) => t || "");
  // A new task cut short by the app being ended. Not over what is typed meanwhile.
  React.useEffect(() => {
    if (isNew) void readDraft("task").then((draft) => draft && setTitle((typed) => typed || draft));
  }, [isNew, setTitle]);
  const [priority, setPriority] = useDerivedState(task.priority, asTaskPriority);
  const [link, setLink] = useDerivedState(task.link, (l) => l || "");
  const [dueDate, setDueDate] = useDerivedState(task.due_date, (d) => (d ? new Date(d) : undefined));
  /** Of a new task only: a saved one keeps its own. */
  const [remind, setRemind] = React.useState<RemindPlan | null>(null);
  const [selectedTagIds, setSelectedTagIds] = useOptimisticTagIds(tagIds);
  const [optimisticState, setOptimisticState] = useDerivedState(persistedTaskState, (s) => s);
  const taskTrashToast = useTaskTrashToast();
  const completedToast = useCompletedToast();
  const [showFinished, setShowFinished] = React.useState(false);
  // What was ticked a moment ago: a subtask stays put for its tick before it folds away.
  const [justDone, setJustDone] = React.useState<ReadonlySet<string>>(new Set());
  const priorityRef = React.useRef<HTMLButtonElement>(null);
  const barRef = React.useRef<HTMLSpanElement>(null);
  const markJustDone = (id: string, on: boolean) =>
    setJustDone((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  // A task without subtasks has no subtask panel until one is asked for.
  const [composing, setComposing] = React.useState(false);
  /** What is open for editing under the card's head. */
  const [panel, setPanel] = React.useState<"link" | "remind" | null>(null);
  const closePanel = () => setPanel(null);

  const [newSubtaskTitle, setNewSubtaskTitle] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);

  // Optimistic UI state
  const [optimisticSubtasks, setOptimisticSubtasks] = React.useState<Task[]>([]);
  const [optimisticSubtaskStates, setOptimisticSubtaskStates] = React.useState<Record<string, string>>({});
  const reduce = useReducedMotion();

  // Reference edges roll up to the root task: recompute from the saved parent
  // title + all saved subtask titles whenever any of them change (deduped in
  // reconcileEntityRefs). Derived from persisted props, so edges track saved
  // state and never race in-flight edits.
  // JSON rather than a joined string: the separator this used to rely on was a
  // NUL byte, and a commit that stripped those left the titles running together
  // — so moving a word between two subtasks changed nothing the effect could see.
  const subtaskTitlesKey = JSON.stringify(subtasks.map((st) => st.title ?? ""));
  React.useEffect(() => {
    if (isNew) return;
    void reconcileEntityRefs(task.id, [task.title ?? "", ...subtasks.map((st) => st.title ?? "")]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id, task.title, subtaskTitlesKey, isNew]);

  // Drop optimistic subtasks once their real rows arrive. Keyed on the set of
  // ids (a stable string) so it adjusts only when membership changes — not on
  // every render, which the query array's churning identity would otherwise
  // cause (and would loop if done here on the array ref).
  const subtaskIdsKey = subtasks.map((st) => st.id).join(",");
  const [prevSubtaskIdsKey, setPrevSubtaskIdsKey] = React.useState(subtaskIdsKey);
  if (prevSubtaskIdsKey !== subtaskIdsKey) {
    setPrevSubtaskIdsKey(subtaskIdsKey);
    setOptimisticSubtasks((prev) => {
      if (prev.length === 0) return prev;
      const filtered = prev.filter((opt) => !subtasks.some((st) => st.id === opt.id));
      return filtered.length !== prev.length ? filtered : prev;
    });
  }

  const combinedSubtasks = [
    ...subtasks,
    ...optimisticSubtasks.filter(opt => !subtasks.some(st => st.id === opt.id))
  ].sort((a, b) => {
    // Parse dates robustly — SQLite uses 'YYYY-MM-DD HH:MM:SS', Supabase uses ISO 8601
    const parse = (d: string | null | undefined) => {
      if (!d) return Infinity;
      const t = new Date(d.replace(' ', 'T')).getTime();
      return isNaN(t) ? Infinity : t;
    };
    return parse(a.created_at) - parse(b.created_at);
  });

  // --- Task Actions ---

  const handleUpdate = (field: string, value: string | null) => {
    if (isNew) return;
    debouncedUpdate(task.id, field, value);
  };

  const persistStateChange = React.useCallback((record: Task, nextState: string) => {
    const persistedState = record.state ?? "pending";
    if (nextState === persistedState) {
      cancelTaskStateWrite(record.id);
      return;
    }
    haptic();
    setTaskState(record.id, nextState);
  }, []);

  const cancelNew = () => {
    writeDraft("task", "");
    onNewCancel?.();
  };

  const handleSaveNew = async () => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) { cancelNew(); return; }
    setIsSaving(true);
    setSaveError(null);
    try {
      // One create path for every surface that makes a task (capture, share,
      // event materialisation, and this draft). The card used to keep its own
      // INSERT, which had already drifted from the shared one.
      await createTask({
        id: task.id,
        title: trimmedTitle,
        priority,
        link,
        dueDate: dueDate ?? null,
        remind: dueDate ? remind : null,
        tags: selectedTagIds,
      });
      writeDraft("task", "");
      onNewSaved?.();
    } catch (error) {
      // Keep the draft on screen so the typed text survives, and put the button
      // back rather than leaving it on "Saving…" for ever.
      logger.error("Failed to save task", error);
      setSaveError("Couldn't save this task. Try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const commitNewSubtask = async () => {
    const subtaskTitle = newSubtaskTitle.trim();
    if (!subtaskTitle) return;
    const newSubtaskId = uuidv4();
    const now = new Date().toISOString();

    // Optimistic update first — no awaits before this
    setNewSubtaskTitle("");
    setOptimisticSubtasks(prev => [...prev, {
      id: newSubtaskId, parent_id: task.id, title: subtaskTitle,
      priority: 'low', state: 'pending', created_at: now,
    } as Task]);

    // Debounced persist
    const userId = await getCurrentUserId();
    debouncedExecute(
      `INSERT INTO tasks (id, user_id, parent_id, title, priority, state, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'low', 'pending', ?, ?)`,
      [newSubtaskId, userId, task.id, subtaskTitle, now, now],
      newSubtaskId
    );
  };

  /** The task's state and its subtasks', as the card shows them, for an Undo to put back. */
  const recordFamily = (state: string) => [
    recordTaskState(task, state),
    ...subtasks.map((st) => recordTaskState(st, optimisticSubtaskStates[st.id] ?? st.state ?? 'pending')),
  ];

  const showStates = (records: ReturnType<typeof recordFamily>) => {
    setOptimisticState(records[0].state);
    setOptimisticSubtaskStates((prev) => ({ ...prev, ...Object.fromEntries(records.slice(1).map((r) => [r.id, r.state])) }));
  };

  const toggleTaskState = async (t: Task) => {
    const persistedState = t.state ?? "pending";
    const currentState = t.parent_id ? (optimisticSubtaskStates[t.id] ?? persistedState) : optimisticState;
    const newState = currentState === 'completed' ? 'pending' : 'completed';

    markJustDone(t.id, newState === 'completed' && !reduce);
    if (newState === 'completed') {
      setTimeout(() => markJustDone(t.id, false), JUST_DONE_MS);
      if (t.parent_id && finishedCount === combinedSubtasks.length - 1) moveEach(barRef.current, "lift");
    }

    const before = t.parent_id ? [] : recordFamily(currentState);

    // Cross-app tie: completing a task that links an Event logs an occurrence.
    const logged = newState === 'completed' ? logLinkedEvents(t.title) : [];

    if (!t.parent_id) {
      setOptimisticState(newState);
      if (newState === 'completed') {
        const updates: Record<string, string> = {};
        subtasks.forEach(st => updates[st.id] = 'completed');
        setOptimisticSubtaskStates(prev => ({ ...prev, ...updates }));
      } else if (currentState !== persistedState) {
        const updates: Record<string, string> = {};
        subtasks.forEach(st => updates[st.id] = st.state ?? 'pending');
        setOptimisticSubtaskStates(prev => ({ ...prev, ...updates }));
      }
    } else {
      setOptimisticSubtaskStates(prev => ({ ...prev, [t.id]: newState }));
    }

    // Debounced writes — merge with any pending field edits for this task
    persistStateChange(t, newState);
    if (newState === 'completed' && !t.parent_id) {
      subtasks.forEach(st => persistStateChange(st, 'completed'));
    } else if (!t.parent_id && currentState !== persistedState) {
      subtasks.forEach(st => persistStateChange(st, st.state ?? 'pending'));
    }

    if (newState === 'completed' && !t.parent_id) {
      const undo = trackTaskCompletion(t.id, before, logged);
      completedToast(title, () => {
        showStates(before);
        undo().catch((error) => logger.error("Failed to undo completing a task", error));
      });
    }
  };

  const trashTask = async (t: Task) => {
    const isSubtask = !!t.parent_id;

    if (isSubtask) {
      // Subtasks are deleted directly — no trash state
      setOptimisticSubtasks(prev => prev.filter(opt => opt.id !== t.id));
      // Cancel any pending INSERT and flush any pending UPDATE before deleting
      cancelExecute(t.id);
      await flushUpdate(t.id, 'tasks');
      await db.execute(`DELETE FROM tasks WHERE id = ?`, [t.id]);
      await deleteSubjectOccurrences(t.id);
      await deleteEntityTags(t.id);
      return;
    }

    // Parent task logic
    if (optimisticState === 'trashed') {
      // Permanently delete — cancel/flush pending writes first, then delete via the
      // shared purge (children + full relationship fan-out). The card animates out
      // via AnimatePresence as the watched query drops it from the list.
      cancelExecute(t.id);
      await flushUpdate(t.id, 'tasks');
      await purgeEntity('task', t.id);
    } else {
      // Move to trash — debounced state flip, plus the shared undo toast and the
      // occurrence-log cascade (hidden while trashed, restored on undo).
      const before = recordFamily(optimisticState);
      setOptimisticState('trashed');
      persistStateChange(t, 'trashed');
      subtasks.forEach(st => persistStateChange(st, 'trashed'));
      taskTrashToast(t.id, stripRefs(t.title ?? ""), () => {
        showStates(before);
        restoreTaskStates(before);
        void cascadeOccurrences(t.id, false);
      });
    }
  };

  const restoreTask = () => {
    const restoredTaskState = task.state === 'trashed' ? 'pending' : persistedTaskState;
    setOptimisticState(restoredTaskState);
    persistStateChange(task, restoredTaskState);
    void cascadeOccurrences(task.id, false);
    if (!task.parent_id) {
      const restoredSubtaskState = task.state === 'trashed' ? 'pending' : null;
      const updates: Record<string, string> = {};
      subtasks.forEach(st => {
        const nextState = restoredSubtaskState ?? st.state ?? 'pending';
        updates[st.id] = nextState;
        persistStateChange(st, nextState);
      });
      setOptimisticSubtaskStates(prev => ({ ...prev, ...updates }));
    }
  };

  // --- Derived UI State ---

  const isTrashed = optimisticState === 'trashed';
  const isDone = optimisticState === 'completed';
  const stateOf = (st: Task) => optimisticSubtaskStates[st.id] || st.state;
  const finishedCount = combinedSubtasks.filter((st) => stateOf(st) === 'completed').length;
  // The trash has no fold: it shows all that would come back.
  const shownSubtasks = combinedSubtasks.filter((st) => isTrashed || showFinished || justDone.has(st.id) || stateOf(st) !== 'completed');
  const showSubtaskPanel = !isNew && (combinedSubtasks.length > 0 || (composing && !isTrashed));

  /** The due date while there is still a day before it to be reminded on. */
  const remindDue = dueDate && !isDone && !isTrashed && getDueDateInfo(dueDate).when === "later" ? dueDate : null;
  const remindOpen = panel === "remind";
  const bell = { open: remindOpen, controls: `${task.id}-remind`, onToggle: () => setPanel(remindOpen ? null : "remind") };
  const remindPanel = { id: `${task.id}-remind`, open: remindOpen, onClose: closePanel };

  const swipe = useSwipeAction(!isNew && !isTrashed, () => void toggleTaskState(task));

  return (
    <motion.div
      layout={false}
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
      transition={{ duration: DURATION.base, ease: EASE.standard }}
      className={cn(
        "group relative rounded-[18px] break-inside-avoid",
        swipe.swiping && "overflow-hidden bg-emerald-600",
      )}
    >
      {swipe.swiping ? (
        <span aria-hidden className="absolute inset-y-0 left-5 flex items-center gap-2 font-heading text-base font-bold text-white">
          {isDone ? <Undo2 className="size-5" /> : <Check className="size-5" strokeWidth={3} />}
          {isDone ? "Reopen" : "Done"}
        </span>
      ) : null}
      <motion.div
        style={{ x: swipe.x }}
        {...swipe.handlers}
        className={cn(
          "relative flex touch-pan-y flex-col overflow-hidden rounded-[18px] border",
          "transition-[background-color,border-color] duration-500 ease-out",
          isTrashed ? "border-rose-200/60 bg-rose-50/40 dark:border-rose-800/30 dark:bg-rose-950/15" : isNew ? "border-app/35 bg-app-tint" : "border-border bg-card",
        )}
      >
      <div className={cn("flex pt-2.5 pb-[7px] pr-3.5", isNew || isTrashed ? "pl-4" : "pl-1.5")}>
        {!isNew && !isTrashed && (
          <CheckButton done={isDone} label={stripRefs(title) || "task"} onToggle={() => void toggleTaskState(task)} />
        )}
        <div className={cn("@container/card min-w-0 flex-1 pt-2.5", isTrashed ? "flex gap-2" : !isNew && "pl-1")}>
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <RefField
              value={title}
              autoFocus={isNew}
              singleLine
              readOnly={isTrashed}
              maxLength={250}
              excludeId={task.id}
              ariaLabel="Task title"
              placeholder={isNew ? "What needs doing?" : "Task title…"}
              onChange={(v) => {
                if (isTrashed) return;
                setTitle(v);
                if (isNew) writeDraft("task", v);
                if (saveError) setSaveError(null);
              }}
              onBlur={() => { if (!isNew && !isTrashed) handleUpdate("title", title); }}
              onCommit={() => { if (isNew) void handleSaveNew(); }}
              className={cn(
                "block min-w-0 flex-1 bg-transparent",
                isNew ? "font-heading text-[22px] leading-[1.25] font-bold tracking-tight" : "text-[17px] leading-[1.35] font-semibold",
                justDone.has(task.id) ? "just-done text-muted-foreground" : isDone || isTrashed ? "text-muted-foreground line-through" : "text-card-foreground",
              )}
            />

            {remindDue ? isNew ? <RemindButton plan={remind} {...bell} due={remindDue} /> : <TaskRemindButton taskId={task.id} {...bell} due={remindDue} /> : null}

            {!isTrashed && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  ref={priorityRef}
                  aria-label={`Priority: ${priority}`}
                  title={`Priority: ${priority}`}
                  className="relative grid size-6 shrink-0 place-items-center rounded-full outline-none after:absolute after:-inset-2.5 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className={cn("size-3.5 rounded-full ring-4 transition-colors", PRIORITY_COLORS[priority]?.bg, PRIORITY_COLORS[priority]?.ring)} />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-36">
                  {PRIORITY_LEVELS.map((p) => (
                    <DropdownMenuItem
                      key={p}
                      onClick={() => { setPriority(p); move(priorityRef.current?.firstElementChild, "pop"); if (!isNew) handleUpdate("priority", p); }}
                      className="cursor-pointer capitalize"
                    >
                      <span className={cn("size-2.5 rounded-full", PRIORITY_COLORS[p].bg)} />
                      {p}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>

          <div className={cn("flex h-9 items-center gap-2", isTrashed ? "-mt-1.5" : "mt-0.5")}>
            {!isTrashed && (
              <>
                <TaskMetadataEditor
                  completed={isDone}
                  dueDate={dueDate}
                  onDueDateChange={(date) => {
                    setDueDate(date);
                    if (!isNew) handleUpdate("due_date", date ? date.toISOString() : null);
                  }}
                  selectedTagIds={selectedTagIds}
                  onSelectedTagIdsChange={setSelectedTagIds}
                  density="compact"
                  dueDateFormat={dueDate && Math.abs(differenceInCalendarDays(dueDate, new Date())) < 300 ? "MMM d" : "MMM d, yyyy"}
                  className="shrink-0 flex-nowrap"
                  showTags={false}
                />
                {/* One line high, so a tag with no room wraps out of sight; the tag button has the count. */}
                <div className="@container min-w-0 flex-1">
                  <SelectedTagPills tagIds={selectedTagIds} linked={!isNew} className="h-9 content-start gap-y-4 overflow-hidden py-[7px] @max-[44px]:hidden" />
                </div>
              </>
            )}

            <div className="-mr-0.5 ml-auto flex shrink-0 items-center max-sm:-mr-1.5">
              {!isTrashed && (
                <>
                  {isNew || link || panel === "link" ? (
                    <LinkButton link={link} open={panel === "link"} controls={`${task.id}-link`} onToggle={() => setPanel(panel === "link" ? null : "link")} />
                  ) : null}
                  <TagSelector
                    selectedTagIds={selectedTagIds}
                    onSelectedTagIdsChange={(ids) => {
                      setSelectedTagIds(ids);
                      if (!isNew) void setEntityTags(task.id, "task", ids);
                    }}
                    showSelectedTags={false}
                    align="end"
                    triggerProps={{ "aria-label": "Tags", title: "Tags" }}
                    triggerContent={
                      <>
                        <TagIcon className="size-4" aria-hidden />
                        {selectedTagIds.length > 1 ? <span className="text-xs leading-none font-semibold" aria-hidden>{selectedTagIds.length}</span> : null}
                      </>
                    }
                    triggerClassName={cn(TOOL, selectedTagIds.length > 1 && "w-auto min-w-7 gap-1 px-1.5 max-sm:w-auto max-sm:min-w-9")}
                  />
                </>
              )}

              {isTrashed && !isNew && (
                <button type="button" onClick={restoreTask} aria-label="Restore task" title="Restore task" className={cn(TOOL, "hover:text-emerald-600")}>
                  <Undo2 className="size-4" aria-hidden />
                </button>
              )}

              {!isNew && (
                <DropdownMenu>
                  <DropdownMenuTrigger aria-label="More actions" className={TOOL}>
                    <Ellipsis className="size-4" aria-hidden />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    {isTrashed || showSubtaskPanel ? null : (
                      <DropdownMenuItem onClick={() => setComposing(true)}>
                        <ListPlus aria-hidden />
                        Add a subtask
                      </DropdownMenuItem>
                    )}
                    {isTrashed || link ? null : (
                      <DropdownMenuItem onClick={() => setPanel("link")}>
                        <Link2 aria-hidden />
                        Add a link
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem variant="destructive" onClick={() => trashTask(task)}>
                      <Trash2 aria-hidden />
                      {isTrashed ? "Delete permanently" : "Move to trash"}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </div>

          {showLinks && !isTrashed && !isNew ? <LinkedFrom targetId={task.id} className="mt-1.5" /> : null}
        </div>
      </div>

      {isTrashed ? null : (
        <LinkPanel
          id={`${task.id}-link`}
          link={link}
          open={panel === "link"}
          onClose={closePanel}
          onLinkChange={(value) => {
            setLink(value);
            if (!isNew) handleUpdate("link", value.trim() || null);
          }}
        />
      )}
      {remindDue ? isNew ? <RemindPanel plan={remind} onChange={setRemind} {...remindPanel} due={remindDue} /> : <TaskRemindPanel taskId={task.id} {...remindPanel} due={remindDue} /> : null}

      {showSubtaskPanel && (
        <div data-no-swipe className="border-t border-border bg-muted/40 px-3.5 pt-3.5 pb-1.5 dark:bg-black/45">
          {combinedSubtasks.length > 0 && !isTrashed ? <SubtaskProgress done={finishedCount} total={combinedSubtasks.length} barRef={barRef} /> : null}

          <div className={cn(combinedSubtasks.length > 0 && !isTrashed && "pt-1.5")}>
            <AnimatePresence initial={false}>
              {shownSubtasks.map((st) => {
                const done = stateOf(st) === 'completed';
                return (
                  <motion.div
                    key={st.id}
                    layout={!reduce}
                    initial={reduce ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
                    transition={{ duration: DURATION.base, ease: EASE.standard }}
                    className="group/subtask flex min-h-11 items-center"
                  >
                    <CornerDownRight className="ml-0.5 size-[15px] shrink-0 text-muted-foreground/60" aria-hidden />
                    {!isTrashed ? (
                      <CheckButton small done={done} label={stripRefs(st.title ?? "") || "subtask"} onToggle={() => void toggleTaskState(st)} />
                    ) : null}

                    <RefField
                      value={st.title || ""}
                      singleLine
                      readOnly={isTrashed}
                      maxLength={250}
                      excludeId={st.id}
                      ariaLabel="Subtask title"
                      onChange={(v) => { if (!isTrashed) debouncedUpdate(st.id, 'title', v); }}
                      className={cn(
                        "block min-w-0 flex-1 bg-transparent py-1 text-[15px] leading-snug",
                        isTrashed && "pl-3",
                        justDone.has(st.id) ? "just-done text-muted-foreground" : done || isTrashed ? "text-muted-foreground line-through" : "text-card-foreground",
                      )}
                    />

                    {!isTrashed && (
                      <button
                        type="button"
                        aria-label={`Delete ${stripRefs(st.title ?? "") || "subtask"}`}
                        title="Delete subtask"
                        onClick={() => void trashTask(st)}
                        className={cn(TOOL, "-mr-1.5 opacity-0 group-hover/subtask:opacity-100 hover:text-destructive focus-visible:opacity-100 pointer-coarse:opacity-100")}
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </button>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {finishedCount > 0 && !isTrashed ? (
              <button
                type="button"
                aria-expanded={showFinished}
                onClick={() => setShowFinished((shown) => !shown)}
                className="flex h-11 w-full items-center gap-3 rounded-lg pl-[31px] text-sm font-semibold text-emerald-700 outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-emerald-400"
              >
                <Check className="size-4" strokeWidth={3} aria-hidden />
                {showFinished ? "Hide finished" : `Show ${finishedCount} finished`}
              </button>
            ) : null}

            {!isTrashed && (
              <div className="flex min-h-11 items-center gap-3 pl-[31px]">
                <Plus className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <RefField
                  value={newSubtaskTitle}
                  autoFocus={composing}
                  singleLine
                  clearOnCommit
                  maxLength={250}
                  excludeId={task.id}
                  ariaLabel="Add subtask"
                  placeholder="Add subtask"
                  onChange={setNewSubtaskTitle}
                  onBlur={() => { if (!newSubtaskTitle.trim()) setComposing(false); }}
                  onCommit={() => void commitNewSubtask()}
                  className="block min-w-0 flex-1 bg-transparent py-1 text-[15px] text-muted-foreground"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Save/Cancel for Drafts */}
      {isNew && (
        <div className="flex items-center justify-end gap-2 border-t border-app/20 p-2.5">
          {saveError ? <p role="alert" className="mr-auto pl-1.5 text-sm text-destructive">{saveError}</p> : null}
          <Button variant="ghost" onClick={cancelNew} disabled={isSaving}>Cancel</Button>
          <Button onClick={handleSaveNew} disabled={!title.trim() || isSaving} className="font-heading font-bold">
            {isSaving ? "Saving…" : "Save task"}
          </Button>
        </div>
      )}
      </motion.div>
    </motion.div>
  );
}
