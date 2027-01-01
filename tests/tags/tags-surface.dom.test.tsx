/// <reference types="vitest/globals" />

/**
 * The tag pages, end to end over a real SQLite: what they list, what the address
 * holds, and what the edit sheet writes.
 */

import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { openTestDatabase, type TestDatabase } from "./sqlite.helpers";

const store = vi.hoisted(() => ({ db: null as unknown, back: vi.fn() }));
vi.mock("@/lib/powersync/db", () => ({
  get db() {
    return store.db;
  },
}));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: () => Promise.resolve("u") }));

// The hook without PowerSync: read on every render, and again whenever the test
// says the data moved.
vi.mock("@/hooks/use-cached-query", async () => {
  const { useReducer, useEffect } = await import("react");
  return {
    useCachedQuery: (sql: string, params: unknown[] = []) => {
      const [, again] = useReducer((n: number) => n + 1, 0);
      useEffect(() => {
        window.addEventListener("test:data", again);
        return () => window.removeEventListener("test:data", again);
      }, []);
      return { data: (store.db as TestDatabase).getAllSync(sql, params), isLoading: false, isFetching: false };
    },
  };
});

// Next keeps these hooks in step with the browser's own history; so does this.
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = (run: () => void) => {
    window.addEventListener("test:url", run);
    return () => window.removeEventListener("test:url", run);
  };
  return {
    usePathname: () => useSyncExternalStore(subscribe, () => window.location.pathname),
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search)),
    useRouter: () => ({ back: store.back, push: vi.fn() }),
  };
});
vi.mock("next/link", () => ({
  default: ({ href, onNavigate, prefetch: _prefetch, onClick, ...rest }: React.ComponentProps<"a"> & { onNavigate?: (e: { preventDefault: () => void }) => void; prefetch?: boolean }) => (
    <a href={href} {...rest} onClick={(event) => { event.preventDefault(); onClick?.(event); onNavigate?.({ preventDefault() {} }); }} />
  ),
}));
vi.mock("@/components/AppHeader", () => ({
  PhoneTitleRow: ({ action }: { action?: React.ReactNode }) => <div>{action}</div>,
  AppHeader: ({ actions, mainAction, phoneTitle }: { actions?: React.ReactNode; mainAction?: { label: string; onClick: () => void }; phoneTitle?: string }) => (
    <div data-testid="header" data-phone-title={phoneTitle}>
      {actions}
      {mainAction ? <button onClick={mainAction.onClick}>{mainAction.label} (main)</button> : null}
    </div>
  ),
}));
vi.mock("@/components/shell/AppBar", () => ({ MoreMenu: () => null }));

import { OPEN_ENTITY_EVENT } from "@/components/links/EntityRefNode";
import { TagsSurface } from "@/components/tags/TagsSurface";
import { ToastProvider } from "@/components/toast/ToastProvider";
import { ITEM_COLORS } from "@/lib/shared/item-colors";

let db: TestDatabase;
const changed = () => act(() => { window.dispatchEvent(new Event("test:data")); });

const open = (url: string) => {
  window.history.replaceState(null, "", url);
  return render(<ToastProvider><TagsSurface /></ToastProvider>);
};
const page = () => screen.getByRole("heading", { level: 1 }).closest("div.slide-in-side") as HTMLElement;
const group = (name: string) => screen.getByRole("region", { name });
const groups = () => within(page()).getAllByRole("region").map((el) => el.getAttribute("aria-label"));
const titles = (name: string) => within(group(name)).getAllByRole("listitem").map((el) => el.querySelector(".truncate")?.textContent);

let push: (typeof window.history)["pushState"];
let replace: (typeof window.history)["replaceState"];
beforeEach(() => {
  push = window.history.pushState;
  replace = window.history.replaceState;
  window.history.replaceState = function (...args) {
    replace.apply(window.history, args);
    window.dispatchEvent(new Event("test:url"));
  };
  window.history.pushState = function (...args) {
    push.apply(window.history, args);
    window.dispatchEvent(new Event("test:url"));
  };
  store.back.mockClear();
  db = openTestDatabase();
  store.db = db;
  const tag = (id: string, name: string, color: string) => db.insert("tags", { id, user_id: "u", name, color, created_at: "2026-01-01" });
  tag("home", "home", "rose");
  tag("spare", "spare", "lime");
  tag("work", "work", "sky");
  let n = 0;
  const link = (entity_id: string, entity_kind: string, ...tags: string[]) => {
    for (const tag_id of tags) db.insert("entity_tags", { id: `l${n++}`, user_id: "u", entity_id, entity_kind, tag_id });
  };
  db.insert("pages", { id: "sys", title: "s", properties: '{"kind":"bookmark"}' });
  db.insert("pages", { id: "n1", title: "Plan", properties: '{"summary":"What comes next"}', updated_at: "2026-12-01" });
  link("n1", "note", "work", "home");
  db.insert("blocks", { id: "b1", type: "bookmark", page_id: "sys", content: '{"url":"https://www.example.com/x","title":"A site"}' });
  link("b1", "bookmark", "work");
  db.insert("blocks", { id: "h1", type: "highlight", page_id: "sys", content: '{"at":"2026-12-26","title":"First day"}' });
  link("h1", "highlight", "work");
  for (let i = 0; i < 10; i++) {
    db.insert("tasks", { id: `t${i}`, title: `Task ${i}`, state: "pending", created_at: `2026-01-1${9 - i}` });
    link(`t${i}`, "task", "work");
  }
  db.insert("tasks", { id: "gone", title: "Trashed", state: "trashed" });
  link("gone", "task", "work");
});
afterEach(() => {
  window.history.pushState = push;
  window.history.replaceState = replace;
});

describe("the index", () => {
  it("lists every tag, fullest first, with its count and an edit button of its own", () => {
    open("/tags");
    const rows = screen.getAllByRole("button", { name: /^Edit / }).map((button) => button.closest("li")!);
    expect(rows.map((row) => within(row).getByRole("link").getAttribute("href"))).toEqual(["/tags/work", "/tags/home", "/tags/spare"]);
    expect(rows[0].textContent).toContain("13 things");
    expect(rows[1].textContent).toContain("1 thing");
    expect(rows[2].textContent).toContain("Not used yet");
    expect(rows[0].textContent).toContain("10 in Tasks");
  });

  it("adds a tag", async () => {
    open("/tags");
    fireEvent.click(screen.getByRole("button", { name: "New tag (main)" }));
    const sheet = await screen.findByRole("dialog");
    expect((within(sheet).getByRole("button", { name: "Add tag" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(sheet).getByRole("textbox", { name: "Name" }), { target: { value: " garden " } });
    fireEvent.click(within(sheet).getByRole("button", { name: "Select tag color lime" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Add tag" }));
    await waitFor(() => expect(db.getAllSync("SELECT name, color FROM tags WHERE name = 'garden'")).toEqual([{ name: "garden", color: "lime" }]));
  });

  it("says so when there are no tags, and offers one", async () => {
    await db.execute("DELETE FROM tags");
    open("/tags");
    expect(screen.getByText(/No tags yet/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add a tag" })).toBeTruthy();
  });
});

describe("a tag", () => {
  it("lists everything that carries it, by kind, without the trash", () => {
    open("/tags/work");
    expect(screen.getByRole("status").textContent).toBe("13 things");
    expect(groups()).toEqual(["Notes", "Tasks", "Bookmarks", "Days"]);
    expect(group("Notes").textContent).toContain("What comes next");
    expect(group("Bookmarks").textContent).toContain("example.com");
    expect(group("Days").textContent).toContain("26 December");
    expect(screen.queryByText("Trashed")).toBeNull();
  });

  it("opens a note and a day as pages, and the rest in the popup", () => {
    const opened = vi.fn();
    window.addEventListener(OPEN_ENTITY_EVENT, opened);
    open("/tags/work");
    expect(within(group("Notes")).getByRole("link").getAttribute("href")).toBe("/notes/n1");
    expect(within(group("Days")).getByRole("link").getAttribute("href")).toBe("/day/2026-12-26");
    fireEvent.click(within(group("Bookmarks")).getByRole("button", { name: /A site/ }));
    expect((opened.mock.calls[0][0] as CustomEvent).detail).toMatchObject({ kind: "bookmark", id: "b1" });
    window.removeEventListener(OPEN_ENTITY_EVENT, opened);
  });

  it("marks a row's other tags, not the one the page is about", () => {
    open("/tags/work");
    expect(within(group("Notes")).getByRole("img").getAttribute("aria-label")).toBe("Also home");
    expect(within(group("Tasks")).queryByRole("img")).toBeNull();
  });

  it("folds a long group until asked", () => {
    open("/tags/work");
    const shown = () => titles("Tasks").filter((title) => title?.startsWith("Task"));
    expect(shown()).toHaveLength(8);
    fireEvent.click(screen.getByRole("button", { name: "Show all 10" }));
    expect(shown()).toHaveLength(10);
    expect(screen.queryByRole("button", { name: /Show all/ })).toBeNull();
  });

  it("shows one kind in full, and keeps it in the address", () => {
    open("/tags/work");
    fireEvent.click(screen.getByRole("button", { name: "Tasks 10" }));
    expect(window.location.search).toBe("?kind=task");
    expect(groups()).toEqual(["Tasks"]);
    expect(titles("Tasks")).toHaveLength(10);
    fireEvent.click(screen.getByRole("button", { name: "All 13" }));
    expect(window.location.search).toBe("");
  });

  it("narrows to things with both tags, and back", () => {
    open("/tags/work");
    fireEvent.click(screen.getByRole("button", { name: "Narrow to home, 1 thing" }));
    expect(window.location.search).toBe("?with=home");
    expect(screen.getByRole("status").textContent).toBe("1 thing");
    expect(groups()).toEqual(["Notes"]);
    expect(screen.queryByRole("button", { name: /^Narrow to/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Stop narrowing to home" }));
    expect(window.location.search).toBe("");
    expect(screen.getByRole("status").textContent).toBe("13 things");
  });

  it("opens an address that is already narrowed, and ignores a tag that is gone", () => {
    open("/tags/work?with=home,nonexistent&kind=note");
    expect(screen.getByRole("status").textContent).toBe("1 thing");
    expect(titles("Notes")).toEqual(["Plan"]);
  });

  it("says when nothing has the tag, and when the tag is gone", () => {
    const { unmount } = open("/tags/spare");
    expect(screen.getByText(/Nothing has this tag yet/)).toBeTruthy();
    unmount();
    open("/tags/nonexistent");
    expect(screen.getByText("This tag is gone.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "All tags" }).getAttribute("href")).toBe("/tags");
  });

  it("moves to another tag from the list beside it", () => {
    open("/tags/work?with=home");
    const list = screen.getByRole("complementary", { name: "Tags" });
    expect(within(list).getByRole("link", { current: "page" }).textContent).toBe("work13");
    fireEvent.click(within(list).getByRole("link", { name: /home/ }));
    expect(window.location.pathname + window.location.search).toBe("/tags/home");
    expect(within(page()).getByRole("heading", { level: 1 }).textContent).toBe("home");
  });
});

describe("the edit sheet", () => {
  const edit = async (url = "/tags/work") => {
    open(url);
    fireEvent.click(screen.getByRole("button", { name: "Edit tag" }));
    return screen.findByRole("dialog");
  };
  const row = () => db.getAllSync<{ name: string; color: string }>("SELECT name, color FROM tags WHERE id = 'work'")[0];

  it("saves a name when the field is left, and puts back an emptied one", async () => {
    const sheet = await edit();
    const name = within(sheet).getByRole("textbox", { name: "Name" }) as HTMLInputElement;
    fireEvent.change(name, { target: { value: "office" } });
    expect(row().name).toBe("work");
    fireEvent.blur(name);
    await waitFor(() => expect(row().name).toBe("office"));
    changed();
    fireEvent.change(name, { target: { value: "  " } });
    fireEvent.blur(name);
    expect(name.value).toBe("office");
    expect(row().name).toBe("office");
  });

  it("saves a name typed just before Escape", async () => {
    const sheet = await edit();
    const name = within(sheet).getByRole("textbox", { name: "Name" });
    act(() => name.focus());
    fireEvent.change(name, { target: { value: "office" } });
    fireEvent.keyDown(name, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(row().name).toBe("office"));
  });

  it("saves a color at once", async () => {
    const sheet = await edit();
    expect(within(sheet).getAllByRole("button", { name: /^Select tag color/ })).toHaveLength(ITEM_COLORS.length);
    fireEvent.click(within(sheet).getByRole("button", { name: "Select tag color lime" }));
    await waitFor(() => expect(row().color).toBe("lime"));
  });

  it("allows a second tag with the same name, and says there is one", async () => {
    const sheet = await edit();
    fireEvent.change(within(sheet).getByRole("textbox", { name: "Name" }), { target: { value: "Home" } });
    expect(within(sheet).getByText("You already have a tag with this name.")).toBeTruthy();
  });

  it("deletes without asking, leaves the page, and undoes it whole", async () => {
    const everything = () => [db.getAllSync("SELECT * FROM tags ORDER BY id"), db.getAllSync("SELECT * FROM entity_tags ORDER BY id")];
    const before = everything();
    const sheet = await edit();
    const steps = window.history.length;
    fireEvent.click(within(sheet).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(window.location.pathname).toBe("/tags"));
    // Not a step of its own: Back would lead to the tag that is gone.
    expect(window.history.length).toBe(steps);
    expect(db.getAllSync("SELECT id FROM tags")).toHaveLength(2);
    expect(db.getAllSync("SELECT id FROM entity_tags WHERE tag_id = 'work'")).toHaveLength(0);

    expect(await screen.findByText("Deleted “work”")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(everything()).toEqual(before));
  });
});
