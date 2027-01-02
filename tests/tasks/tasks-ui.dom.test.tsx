import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TestDatabase } from "../tags/sqlite.helpers";

/**
 * The tasks page and its card over a real SQLite, so what is checked is the rows
 * a click leaves behind and the rows a query brings to the screen.
 */

const h = vi.hoisted(() => ({
  db: {} as Record<string, unknown>,
  search: "",
  observers: [] as { fire: () => void }[],
  queries: { t: null as unknown as TestDatabase },
}));

vi.mock("@/lib/powersync/db", () => ({ db: h.db }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "user-1" }));
vi.mock("@powersync/react", async () => {
  const { useMemo } = await import("react");
  return {
    usePowerSync: () => h.db,
    // One read per query, held steady across renders as the real hook does.
    useQuery: (sql: string, params: unknown[] = []) => {
      const key = JSON.stringify(params);
      // eslint-disable-next-line react-hooks/exhaustive-deps
      const data = useMemo(() => h.queries.t.all(sql, params), [sql, key]);
      return { data, isLoading: false, isFetching: false };
    },
  };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/tasks",
  useSearchParams: () => new URLSearchParams(h.search),
}));
vi.mock("@/components/AppHeader", () => ({
  AppHeader: ({ actions, mainAction, children }: { actions: React.ReactNode; mainAction: { label: string; onClick: () => void }; children: React.ReactNode }) => (
    <header>{actions}<button onClick={mainAction.onClick}>{mainAction.label}</button>{children}</header>
  ),
}));
vi.mock("@/components/links/LinkedFrom", () => ({ LinkedFrom: () => null }));
vi.mock("@/lib/links/entity-refs", () => ({ reconcileEntityRefs: vi.fn() }));
// The real field is a rich text editor, which jsdom can't lay out.
vi.mock("@/components/links/RefField", () => ({
  RefField: (p: { value: string; ariaLabel?: string; autoFocus?: boolean; readOnly?: boolean; onChange: (v: string) => void; onBlur?: () => void; onCommit?: () => void }) => (
    <input
      aria-label={p.ariaLabel}
      value={p.value}
      autoFocus={p.autoFocus}
      readOnly={p.readOnly}
      onChange={(e) => p.onChange(e.target.value)}
      onBlur={p.onBlur}
      onKeyDown={(e) => { if (e.key === "Enter") p.onCommit?.(); }}
    />
  ),
}));

import TasksPage from "@/app/tasks/page";
import { TodayTasks } from "@/components/dashboard/TodayTasks";
import { TaskCard } from "@/components/tasks/TaskCard";
import { ToastProvider } from "@/components/toast/ToastProvider";
import { clearRememberedQueries } from "@/hooks/use-cached-query";
import type { Task } from "@/lib/powersync/AppSchema";

import { openTestDatabase } from "../tags/sqlite.helpers";

const NOW = new Date(2026, 5, 15, 12);
const day = (n: number) => new Date(2026, 5, n).toISOString();
const DONE_AT = "2026-01-02T03:04:05.000Z";

let t: TestDatabase;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  t = openTestDatabase();
  Object.assign(h.db, t);
  h.queries.t = t;
  h.search = "";
  h.observers.length = 0;
  clearRememberedQueries();
  Element.prototype.scrollTo = vi.fn() as never;
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private cb: (entries: { isIntersecting: boolean }[]) => void) {}
    observe() { h.observers.push({ fire: () => this.cb([{ isIntersecting: true }]) }); }
    unobserve() {}
    disconnect() {}
  });
});

afterEach(async () => {
  // Before the clock is handed back: jsdom runs every animation frame off one
  // interval, so a frame left on the fake clock would stop them all, and nothing
  // in a later test could finish leaving.
  cleanup();
  await act(() => vi.runAllTimersAsync());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function add(id: string, row: Record<string, string | null> = {}) {
  t.insert("tasks", { id, title: id, state: "pending", priority: "medium", created_at: day(1), ...row });
}
const task = (id: string) => t.all<Task>("SELECT * FROM tasks WHERE id = ?", [id])[0];
const children = (id: string) => t.all<Task>("SELECT * FROM tasks WHERE parent_id = ?", [id]);
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const titles = (root: HTMLElement) => within(root).getAllByRole("textbox", { name: "Task title" }).map((el) => (el as HTMLInputElement).value);

/** The due-date sections; the toast stack is a region too. */
const sections = () => screen.queryAllByRole("region").filter((el) => el.tagName === "SECTION");

function showCard(id: string) {
  return render(<ToastProvider><TaskCard task={task(id)} subtasks={children(id)} /></ToastProvider>);
}
function showPage() {
  return render(<ToastProvider><TasksPage /></ToastProvider>);
}

describe("completing a task from its card", () => {
  it("says so, and Undo puts back the task, its subtasks and the event log", async () => {
    add("a", { title: "Cut hair [[Haircut|event:3f2504e0-4f89-41d3-9a0c-0305e82c3301]]" });
    add("s1", { parent_id: "a", state: "completed", completed_at: DONE_AT });
    add("s2", { parent_id: "a" });
    showCard("a");

    click(/^Complete Cut hair/);
    await wait(1500);
    expect(task("a").state).toBe("completed");
    expect(task("a").completed_at).not.toBeNull();
    expect(t.all("SELECT id FROM blocks WHERE type = 'occurrence'")).toHaveLength(1);
    expect(screen.getByText(/^Completed “Cut hair/).textContent).not.toContain("[[");

    click("Undo");
    await wait(500);
    expect([task("a").state, task("a").completed_at]).toEqual(["pending", null]);
    expect(children("a").map((s) => [s.id, s.state, s.completed_at])).toEqual([["s1", "completed", DONE_AT], ["s2", "pending", null]]);
    expect(t.all("SELECT id FROM blocks WHERE type = 'occurrence'")).toHaveLength(0);
    expect(screen.getByRole("button", { name: /^Complete Cut hair/ }).getAttribute("aria-pressed")).toBe("false");
  });

  it("stays quiet for a subtask, and for reopening", async () => {
    add("a", { state: "completed", completed_at: DONE_AT });
    add("s1", { parent_id: "a" });
    showCard("a");
    click("Complete s1");
    click("Reopen a");
    await wait(1500);
    expect(task("s1").state).toBe("completed");
    expect(task("a").state).toBe("pending");
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });
});

describe("a tick is seen before its row goes", () => {
  it("in a card's subtasks", async () => {
    add("a");
    add("s1", { parent_id: "a" });
    add("s2", { parent_id: "a" });
    showCard("a");
    click("Complete s1");
    await wait(300);
    expect(screen.getByRole("button", { name: "Reopen s1" })).toBeTruthy();
    await wait(900);
    expect(screen.queryByRole("button", { name: "Reopen s1" })).toBeNull();
  });

  it("on Dash, where an Undo in that moment keeps it", async () => {
    add("a", { due_date: day(10) });
    render(<ToastProvider><TodayTasks /></ToastProvider>);
    click("Mark complete");
    await wait(300);
    expect(screen.getByRole("button", { name: "Mark complete" })).toBeTruthy();
    click("Undo");
    await wait(2000);
    expect(screen.getByRole("button", { name: "Mark complete" })).toBeTruthy();
    expect(task("a").state).toBe("pending");
  });
});

describe("completing a task from Dash", () => {
  it("does and undoes all that the card does", async () => {
    add("a", { title: "Cut hair [[Haircut|event:3f2504e0-4f89-41d3-9a0c-0305e82c3301]]", due_date: day(10) });
    add("s1", { parent_id: "a", state: "completed", completed_at: DONE_AT });
    add("s2", { parent_id: "a" });
    render(<ToastProvider><TodayTasks /></ToastProvider>);

    click("Mark complete");
    await wait(1500);
    expect(screen.queryByRole("button", { name: "Mark complete" })).toBeNull();
    expect([task("a").state, ...children("a").map((s) => s.state)]).toEqual(["completed", "completed", "completed"]);
    expect(task("s1").completed_at).toBe(DONE_AT);
    expect(t.all("SELECT id FROM blocks WHERE type = 'occurrence'")).toHaveLength(1);
    expect(screen.getByText(/^Completed “Cut hair/)).toBeTruthy();

    click("Undo");
    await wait(500);
    expect([task("a").state, task("a").completed_at]).toEqual(["pending", null]);
    expect(children("a").map((s) => [s.state, s.completed_at])).toEqual([["completed", DONE_AT], ["pending", null]]);
    expect(t.all("SELECT id FROM blocks WHERE type = 'occurrence'")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Mark complete" })).toBeTruthy();
  });
});

describe("swiping a card on a phone", () => {
  let phone = true;
  const realMatchMedia = window.matchMedia;
  beforeEach(() => {
    phone = true;
    window.matchMedia = ((q: string) => ({ ...realMatchMedia(q), matches: q.includes("max-width") && phone })) as typeof window.matchMedia;
  });
  afterEach(() => { window.matchMedia = realMatchMedia; });

  /** Drag from `el` through each point, then let go (or have the browser take over). */
  function drag(el: Element, points: [number, number][], { pointerType = "touch", end = "up" } = {}) {
    const init = { pointerId: 1, pointerType, bubbles: true };
    fireEvent.pointerDown(el, { ...init, clientX: 0, clientY: 0 });
    for (const [clientX, clientY] of points) fireEvent.pointerMove(el, { ...init, clientX, clientY });
    const [clientX, clientY] = points.at(-1)!;
    if (end === "cancel") fireEvent.pointerCancel(el, { ...init, clientX, clientY });
    else fireEvent.pointerUp(el, { ...init, clientX, clientY });
  }
  const FULL: [number, number][] = [[20, 2], [60, 5], [130, 8]];
  const checked = () => screen.getAllByRole("button", { name: /^(Complete|Reopen) a$/ })[0].getAttribute("aria-pressed");
  /** A plain spot on the card: the row under the title. */
  const spot = () => screen.getByRole("button", { name: "More actions" }).parentElement!;
  const cardOf = () => spot().closest<HTMLElement>(".touch-pan-y")!;

  it("completes the task with the same Undo as the check", async () => {
    add("a");
    showCard("a");
    drag(spot(), FULL);
    await wait(1500);
    expect(task("a").state).toBe("completed");
    expect(screen.getByText("Completed “a”")).toBeTruthy();
    click("Undo");
    await wait(500);
    expect([task("a").state, task("a").completed_at]).toEqual(["pending", null]);
  });

  it("follows the finger, and goes back if let go early", async () => {
    add("a");
    showCard("a");
    const init = { pointerId: 1, pointerType: "touch", clientY: 0 };
    fireEvent.pointerDown(spot(), { ...init, clientX: 0 });
    fireEvent.pointerMove(spot(), { ...init, clientX: 60 });
    await wait(50);
    expect(screen.getByText("Done")).toBeTruthy();
    expect(cardOf().style.transform).toContain("60px");
    fireEvent.pointerUp(spot(), { ...init, clientX: 60 });
    await wait(1500);
    await wait(50);
    expect(cardOf().style.transform).not.toContain("px");
    expect(screen.queryByText("Done")).toBeNull();
    expect(checked()).toBe("false");
  });

  it("leaves scrolling, left swipes and gestures the browser takes alone", () => {
    add("a");
    showCard("a");
    drag(spot(), [[8, 14], [130, 40]]);
    expect(checked()).toBe("false");
    drag(spot(), [[-40, 0], [130, 0]]);
    expect(checked()).toBe("false");
    drag(spot(), FULL, { end: "cancel" });
    expect(checked()).toBe("false");
  });

  it("answers to a finger on a phone only", () => {
    add("a");
    showCard("a");
    drag(spot(), FULL, { pointerType: "mouse" });
    phone = false;
    drag(spot(), FULL);
    expect(checked()).toBe("false");
    phone = true;
    drag(spot(), FULL);
    expect(checked()).toBe("true");
  });

  it("starts on a button, the check included, without pressing it", () => {
    add("a", { due_date: null });
    showCard("a");
    const check = screen.getByRole("button", { name: /^Complete / });
    drag(check, FULL);
    fireEvent.click(check);
    expect(checked()).toBe("true");
  });

  it("doesn't start in the subtasks, or on a strip that scrolls sideways", () => {
    add("a", { link: "https://x.example" });
    add("s1", { parent_id: "a" });
    showCard("a");
    drag(screen.getByRole("textbox", { name: "Subtask title" }).parentElement!, FULL);
    drag(screen.getByRole("img", { name: "0 of 1 subtasks done" }), FULL);
    expect(checked()).toBe("false");

    const strip = spot();
    strip.style.overflowX = "auto";
    Object.defineProperty(strip, "scrollWidth", { value: 400, configurable: true });
    drag(strip, FULL);
    expect(checked()).toBe("false");
  });

  it("doesn't move a trashed card", () => {
    add("a", { state: "trashed" });
    showCard("a");
    drag(spot(), FULL);
    expect(screen.queryByText(/Completed/)).toBeNull();
    expect(screen.getByRole("button", { name: "Restore task" })).toBeTruthy();
  });
});

describe("the trash toast", () => {
  it("restores the task and each subtask as it was, even once the delete is saved", async () => {
    add("a", { state: "completed", completed_at: DONE_AT });
    add("s1", { parent_id: "a", state: "completed", completed_at: DONE_AT });
    add("s2", { parent_id: "a" });
    showCard("a");

    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    await wait(50);
    fireEvent.click(screen.getByRole("menuitem", { name: "Move to trash" }));
    await wait(1500);
    expect(children("a").map((s) => s.state)).toEqual(["trashed", "trashed"]);

    click("Undo");
    await wait(500);
    expect([task("a").state, task("a").completed_at]).toEqual(["completed", DONE_AT]);
    expect(children("a").map((s) => [s.state, s.completed_at])).toEqual([["completed", DONE_AT], ["pending", null]]);
  });
});

describe("subtasks", () => {
  it("counts the finished ones and folds them away", async () => {
    add("a");
    for (let i = 1; i <= 9; i++) add(`done-${i}`, { parent_id: "a", state: "completed", completed_at: DONE_AT });
    for (let i = 1; i <= 3; i++) add(`open-${i}`, { parent_id: "a" });
    showCard("a");

    const shown = () => screen.getAllByRole("textbox", { name: "Subtask title" }).length;
    expect(screen.getByRole("img", { name: "9 of 12 subtasks done" }).textContent).toBe("9 of 12");
    expect(shown()).toBe(3);

    click("Show 9 finished");
    expect(shown()).toBe(12);
    expect(screen.getByRole("button", { name: "Hide finished" }).getAttribute("aria-expanded")).toBe("true");
    click("Hide finished");
    await wait(500);
    expect(shown()).toBe(3);
  });

  it("offers the first subtask from the card, and puts the field away if left empty", () => {
    add("a");
    showCard("a");
    expect(screen.queryByRole("textbox", { name: "Add subtask" })).toBeNull();
    click("More actions");
    fireEvent.click(screen.getByRole("menuitem", { name: "Add a subtask" }));
    const field = screen.getByRole("textbox", { name: "Add subtask" });
    expect(document.activeElement).toBe(field);
    fireEvent.blur(field);
    expect(screen.queryByRole("textbox", { name: "Add subtask" })).toBeNull();

    click("More actions");
    fireEvent.click(screen.getByRole("menuitem", { name: "Add a subtask" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Add subtask" }), { target: { value: "Step one" } });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Add subtask" }), { key: "Enter" });
    expect((screen.getByRole("textbox", { name: "Subtask title" }) as HTMLInputElement).value).toBe("Step one");
  });

  it("opens the link in the card, and removes it only from Remove link", async () => {
    add("a", { link: "https://x.example" });
    showCard("a");
    const opener = () => screen.getByRole("button", { name: "Link: x.example" });
    const isOpen = async () => {
      await wait(500);
      return screen.queryByRole("group", { name: "Link" }) !== null;
    };
    fireEvent.click(opener());
    expect(opener().getAttribute("aria-expanded")).toBe("true");
    // Three ways to close it, and none touches the link.
    fireEvent.click(opener());
    expect(await isOpen()).toBe(false);
    fireEvent.click(opener());
    click("Close link");
    expect(await isOpen()).toBe(false);
    expect(document.activeElement).toBe(opener());
    fireEvent.click(opener());
    fireEvent.keyDown(screen.getByRole("group", { name: "Link" }), { key: "Escape" });
    expect(await isOpen()).toBe(false);
    await wait(1500);
    expect(task("a").link).toBe("https://x.example");

    fireEvent.click(opener());
    click("Remove link");
    await wait(1500);
    expect(task("a").link).toBeNull();
    expect(screen.queryByRole("button", { name: /^Link: / })).toBeNull();
  });

  it("adds a link from the menu, and has one thing open at a time", async () => {
    add("a", { due_date: day(20) });
    showCard("a");
    click("More actions");
    fireEvent.click(screen.getByRole("menuitem", { name: "Add a link" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Link address" }), { target: { value: "https://y.example" } });
    click("Reminders");
    await wait(500);
    expect(screen.queryByRole("group", { name: "Link" })).toBeNull();
    expect(screen.getByRole("group", { name: "Reminders" })).toBeTruthy();
    await wait(1500);
    expect(task("a").link).toBe("https://y.example");
  });
});

describe("the tasks page", () => {
  it("groups by due date, with Overdue in red", () => {
    add("late", { due_date: day(10) });
    add("now", { due_date: day(15) });
    add("soon", { due_date: day(20) });
    add("whenever");
    showPage();
    expect(sections().map((el) => [el.getAttribute("aria-label"), titles(el)])).toEqual([
      ["Overdue", ["late"]], ["Today", ["now"]], ["Upcoming", ["soon"]], ["No date", ["whenever"]],
    ]);
    expect(screen.getByRole("heading", { name: /Overdue/ }).className).toContain("red");
    expect(screen.getByRole("heading", { name: /Today/ }).className).not.toContain("red");
  });

  it("heads the list by what it is sorted by, and turns it around from the address", () => {
    add("b", { priority: "low" });
    add("a", { priority: "urgent" });
    h.search = "sort=priority";
    const { unmount } = showPage();
    expect(screen.getByRole("button", { name: "Sort: Priority, most urgent first" })).toBeTruthy();
    expect(sections().map((el) => [el.getAttribute("aria-label"), titles(el)])).toEqual([["Urgent", ["a"]], ["Low", ["b"]]]);
    unmount();

    h.search = "sort=priority&reverse=1";
    showPage();
    expect(screen.getByRole("button", { name: "Sort: Priority, least urgent first" })).toBeTruthy();
    expect(sections().map((el) => el.getAttribute("aria-label"))).toEqual(["Low", "Urgent"]);
  });

  it("is one flat list by title, or by date under another state", () => {
    add("late", { due_date: day(10) });
    add("done", { state: "completed", due_date: day(10) });
    h.search = "sort=title";
    const { unmount } = showPage();
    expect(sections()).toEqual([]);
    expect(titles(document.body)).toEqual(["late"]);
    unmount();

    h.search = "";
    showPage();
    click("completed");
    expect(sections()).toEqual([]);
    expect(titles(document.body)).toEqual(expect.arrayContaining(["late", "done"]));
  });

  it("loads the rest of a section as its end comes near, without touching the others", () => {
    for (let i = 0; i < 30; i++) add(`late-${String(i).padStart(2, "0")}`, { due_date: day(1) });
    add("now", { due_date: day(15) });
    showPage();
    const overdue = () => screen.getByRole("region", { name: "Overdue" });
    expect(titles(overdue())).toHaveLength(12);
    expect(within(overdue()).getByText("30")).toBeTruthy();
    expect(titles(screen.getByRole("region", { name: "Today" }))).toEqual(["now"]);

    act(() => h.observers.at(-1)!.fire());
    expect(titles(overdue())).toHaveLength(24);
    act(() => h.observers.at(-1)!.fire());
    expect(new Set(titles(overdue())).size).toBe(30);
    expect(screen.queryByText("Loading more…")).toBeNull();
    expect(screen.getByText("All 31 tasks loaded")).toBeTruthy();
  });

  it("puts a new task's draft first and focused, and saves it", async () => {
    add("late", { due_date: day(10) });
    showPage();
    click("New task");
    const field = screen.getAllByRole("textbox", { name: "Task title" })[0] as HTMLInputElement;
    expect(document.activeElement).toBe(field);
    expect(Element.prototype.scrollTo).toHaveBeenCalledWith({ top: 0 });

    fireEvent.change(field, { target: { value: "Buy milk" } });
    click("Save task");
    await wait(500);
    expect(t.all<Task>("SELECT * FROM tasks WHERE title = 'Buy milk'")).toHaveLength(1);
    expect(screen.getByText("Task added")).toBeTruthy();
    // The draft fades out; it doesn't stay behind as a second copy.
    await wait(2000);
    expect(screen.queryByRole("button", { name: "Save task" })).toBeNull();
  });

  it("goes back to the draft already open instead of adding another", () => {
    // With a task in the list, only the header holds this button.
    add("late", { due_date: day(10) });
    showPage();
    click("New task");
    (document.activeElement as HTMLElement).blur();
    fireEvent.click(screen.getAllByRole("button", { name: "New task" })[0]);
    expect(screen.getAllByRole("button", { name: "Save task" })).toHaveLength(1);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Task title");
  });

  it("opens a draft for ?new=1", async () => {
    h.search = "new=1";
    showPage();
    await wait(50);
    expect(screen.getByRole("button", { name: "Save task" })).toBeTruthy();
  });

  it("links to the tags page", () => {
    showPage();
    expect(screen.getByRole("link", { name: "Manage tags" }).getAttribute("href")).toBe("/tags");
  });

  it("tells an empty account from an empty filter", () => {
    const { unmount } = showPage();
    expect(screen.getByText(/No tasks yet/)).toBeTruthy();
    unmount();
    clearRememberedQueries();

    add("done", { state: "completed" });
    showPage();
    expect(screen.getByText("No tasks match your filters.")).toBeTruthy();
    click("Clear filters");
    expect(titles(document.body)).toEqual(["done"]);
  });

  it("moves the filters in use to the front", () => {
    add("a", { priority: "urgent" });
    showPage();
    const names = () => within(screen.getByRole("group", { name: "Filters" })).getAllByRole("button").map((b) => [b.textContent, b.getAttribute("aria-pressed")]);
    expect(names()[0]).toEqual(["pending", "true"]);
    click("urgent");
    expect(names().slice(0, 3)).toEqual([["pending", "true"], ["urgent", "true"], ["completed", "false"]]);
  });
});
