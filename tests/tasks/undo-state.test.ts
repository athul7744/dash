/// <reference types="vitest/globals" />

/**
 * Taking back a completed task, against a real SQLite: the rows after an Undo
 * have to be the rows from before, and that includes the ones completing adds.
 */

import { addDays, format } from "date-fns";

import type { TestDatabase } from "../tags/sqlite.helpers";

const h = vi.hoisted(() => ({ db: {} as Record<string, unknown> }));
vi.mock("@/lib/powersync/db", () => ({ db: h.db }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "user-1" }));

import { EVENTS_KEY, logOccurrence } from "@/lib/events/events";
import { materializeDueEvents } from "@/lib/events/materialize";
import { systemPageId } from "@/lib/notes/system-pages";
import type { Task } from "@/lib/powersync/AppSchema";
import { debouncedUpdate } from "@/lib/shared/debounced-update";
import { setTaskState } from "@/lib/tasks/tasks";
import { recordTaskState, restoreTaskStates, trackTaskCompletion } from "@/lib/tasks/undo-state";

import { openTestDatabase } from "../tags/sqlite.helpers";

let t: TestDatabase;
beforeEach(() => {
  vi.useFakeTimers();
  t = openTestDatabase();
  Object.assign(h.db, t);
});
afterEach(async () => {
  await vi.runAllTimersAsync();
  vi.useRealTimers();
});

const DONE_AT = "2026-01-02T03:04:05.000Z";
const add = (id: string, state: string, completed_at: string | null = null) => t.insert("tasks", { id, state, completed_at });
const task = (id: string) => t.all<Task>("SELECT * FROM tasks WHERE id = ?", [id])[0];
const stateOf = (id: string) => [task(id).state, task(id).completed_at];
const occurrences = () => t.all<{ id: string }>("SELECT id FROM blocks WHERE type = 'occurrence'");

describe("restoreTaskStates", () => {
  it("puts a saved change back, with the time it was first completed", async () => {
    add("parent", "pending");
    add("sub-done", "completed", DONE_AT);
    const before = [recordTaskState(task("parent")), recordTaskState(task("sub-done"))];

    setTaskState("parent", "trashed");
    setTaskState("sub-done", "trashed");
    await vi.advanceTimersByTimeAsync(1500);
    expect(stateOf("sub-done")).toEqual(["trashed", null]);

    restoreTaskStates(before);
    await vi.advanceTimersByTimeAsync(500);
    expect(stateOf("parent")).toEqual(["pending", null]);
    expect(stateOf("sub-done")).toEqual(["completed", DONE_AT]);
  });

  it("wins over a change that is still waiting to be saved", async () => {
    add("a", "pending");
    const before = [recordTaskState(task("a"))];
    setTaskState("a", "completed");
    restoreTaskStates(before);
    await vi.advanceTimersByTimeAsync(3000);
    expect(stateOf("a")).toEqual(["pending", null]);
  });

  it("records what the card shows when the row hasn't caught up", () => {
    add("a", "pending");
    expect(recordTaskState(task("a"), "completed")).toMatchObject({ state: "completed", completedAt: expect.any(String) });
    add("b", "completed", DONE_AT);
    expect(recordTaskState(task("b"), "pending")).toMatchObject({ state: "pending", completedAt: null });
  });
});

describe("trackTaskCompletion", () => {
  it("removes the log of an event its title links", async () => {
    add("a", "pending");
    const undo = trackTaskCompletion("a", [recordTaskState(task("a"))], [logOccurrence("ev-1", { source: "task" })]);
    setTaskState("a", "completed");
    await vi.advanceTimersByTimeAsync(1500);
    expect(occurrences()).toHaveLength(1);

    await undo();
    await vi.advanceTimersByTimeAsync(500);
    expect(occurrences()).toHaveLength(0);
    expect(stateOf("a")).toEqual(["pending", null]);
  });

  it("removes what the scheduler logged, and lets it log again later", async () => {
    add("a", "pending");
    t.insert("blocks", { id: "ev-1", page_id: systemPageId("user-1", "event", EVENTS_KEY), type: "event", content: JSON.stringify({ title: "Haircut", lastTaskId: "a", lastMaterializedKey: "2026-06-01" }) });

    const complete = async () => {
      const undo = trackTaskCompletion("a", [recordTaskState(task("a"))], []);
      setTaskState("a", "completed");
      await vi.advanceTimersByTimeAsync(1500);
      await materializeDueEvents();
      return undo;
    };

    const undo = await complete();
    expect(occurrences()).toHaveLength(1);
    await undo();
    await vi.advanceTimersByTimeAsync(500);
    expect(occurrences()).toHaveLength(0);

    await complete();
    expect(occurrences()).toHaveLength(1);
  });

  it("leaves a log from before this completion alone", async () => {
    add("a", "completed", DONE_AT);
    t.insert("blocks", { id: "ev-1", page_id: systemPageId("user-1", "event", EVENTS_KEY), type: "event", content: JSON.stringify({ title: "Haircut", lastTaskId: "a", lastMaterializedKey: "k" }) });
    await materializeDueEvents();
    expect(occurrences()).toHaveLength(1);

    // Reopened and finished again: the scheduler has nothing more to log.
    await trackTaskCompletion("a", [recordTaskState(task("a"), "pending")], [])();
    expect(occurrences()).toHaveLength(1);
  });
});

describe("undoing after the scheduler has made the next task", () => {
  // Around the real day, which is the one SQLite stamps `updated_at` with.
  const inDays = (n: number) => format(addDays(new Date(), n), "yyyy-MM-dd");
  const KEY = inDays(-1);
  const EARLIER = inDays(-2);
  const EVENT_TAG = { entity_id: "ev-1", entity_kind: "event", tag_id: "tag-1" };
  const event = () => JSON.parse(t.all<{ content: string }>("SELECT content FROM blocks WHERE id = 'ev-1'")[0].content);
  const followOn = () => t.all<Task>("SELECT * FROM tasks WHERE id <> 'a' AND parent_id IS NULL");

  /** Complete "a", a daily event's task, and let the scheduler log it and make the next one. */
  async function completeAndMoveOn(over: Record<string, unknown> = {}) {
    add("a", "pending");
    t.insert("entity_tags", { id: "et-1", ...EVENT_TAG });
    t.insert("blocks", {
      id: "ev-1", page_id: systemPageId("user-1", "event", EVENTS_KEY), type: "event",
      content: JSON.stringify({ title: "Water plants", link: "https://x.example", active: true, schedule: { freq: "interval", days: 1 }, daysBefore: 1, lastTaskId: "a", lastMaterializedKey: KEY, lastLoggedKey: EARLIER, ...over }),
    });
    const undo = trackTaskCompletion("a", [recordTaskState(task("a"))], []);
    setTaskState("a", "completed");
    await vi.advanceTimersByTimeAsync(1500);
    await materializeDueEvents();
    expect(followOn()).toHaveLength(1);
    expect(event().lastTaskId).toBe(followOn()[0].id);
    return async () => {
      await undo();
      await vi.advanceTimersByTimeAsync(500);
    };
  }

  it("removes that task and points the event back, so completing again is logged", async () => {
    const undo = await completeAndMoveOn();
    await undo();
    expect(followOn()).toHaveLength(0);
    expect(t.all("SELECT id FROM entity_tags WHERE entity_kind = 'task'")).toHaveLength(0);
    expect(occurrences()).toHaveLength(0);
    expect(event()).toMatchObject({ lastTaskId: "a", lastMaterializedKey: KEY, lastLoggedKey: EARLIER, active: true });
    expect(stateOf("a")).toEqual(["pending", null]);

    setTaskState("a", "completed");
    await vi.advanceTimersByTimeAsync(1500);
    await materializeDueEvents();
    expect(occurrences()).toHaveLength(1);
    expect(followOn()).toHaveLength(1);
  });

  it("brings back a one-off that its task had retired", async () => {
    const undo = await completeAndMoveOn({ schedule: { freq: "once", date: inDays(1) }, lastMaterializedKey: "manual:a" });
    expect(event().active).toBe(false);
    await undo();
    expect(event()).toMatchObject({ active: true, lastTaskId: "a", lastMaterializedKey: "manual:a" });
    expect(followOn()).toHaveLength(0);
  });

  it("keeps a log from an earlier completion", async () => {
    const undo = await completeAndMoveOn({ lastLoggedKey: KEY });
    await logOccurrence("ev-1", { source: "schedule" });
    await undo();
    expect(followOn()).toHaveLength(0);
    expect(event()).toMatchObject({ lastTaskId: "a", lastLoggedKey: KEY });
    expect(occurrences()).toHaveLength(1);
  });

  const set = (column: string, value: string) => (id: string) => void t.execute(`UPDATE tasks SET ${column} = ? WHERE id = ?`, [value, id]);
  it.each<[string, (id: string) => void]>([
    ["finished", set("state", "completed")],
    ["renamed", set("title", "Water the ferns")],
    ["moved to another hour", (id) => set("due_date", new Date(new Date(task(id).due_date!).getTime() + 3_600_000).toISOString())(id)],
    ["given another link", set("link", "https://y.example")],
    ["given another priority", set("priority", "urgent")],
    ["given a subtask", (id) => t.insert("tasks", { id: "sub", parent_id: id, state: "pending" })],
    ["tagged", (id) => t.insert("entity_tags", { id: "et-2", entity_id: id, entity_kind: "task", tag_id: "tag-2" })],
    ["linked to", (id) => t.insert("edges", { id: "e-1", source_block_id: "note-1", target_id: id, type: "ref" })],
    ["edited a moment ago, not yet saved", (id) => debouncedUpdate(id, "title", "Water the ferns")],
  ])("leaves the event and its next task alone once that task is %s", async (_name, touch) => {
    const undo = await completeAndMoveOn();
    touch(followOn()[0].id);
    const before = event();
    await undo();
    expect(followOn()).toHaveLength(1);
    expect(event()).toEqual(before);
    expect(occurrences()).toHaveLength(1);
    // The task itself still goes back.
    expect(stateOf("a")).toEqual(["pending", null]);
  });
});
