/// <reference types="vitest/globals" />

/**
 * What a tag page lists: the SQL is run for real, over the app's own tables,
 * because every rule here (which items count, what narrowing means, what the
 * trash hides) is a WHERE clause.
 */

import {
  coTagsQuery,
  foldTagUsage,
  highlightDetail,
  kindCountsQuery,
  parseTagView,
  tagHref,
  tagIdFromPath,
  TAG_USAGE_SQL,
  taggedRowsQuery,
  taskDetail,
  type SqlQuery,
} from "@/lib/tags/tagged-items";

import { openTestDatabase, type TestDatabase } from "./sqlite.helpers";

let db: TestDatabase;
const all = <T = { id: string }>(query: SqlQuery) => db.getAll<T>(query.sql, query.params);
const ids = async (query: SqlQuery) => (await all(query)).map((row) => row.id);

let linkId = 0;
const tagWith = (entity: string, kind: string, ...tags: string[]) => {
  for (const tag of tags) db.insert("entity_tags", { id: `l${linkId++}`, user_id: "u", entity_id: entity, entity_kind: kind, tag_id: tag });
};
const task = (id: string, row: Record<string, string | null> = {}) => db.insert("tasks", { id, title: id, state: "pending", created_at: "2026-01-01", ...row });
const page = (id: string, row: Record<string, string | null> = {}) => db.insert("pages", { id, title: id, properties: "{}", updated_at: "2026-01-01", ...row });
const block = (id: string, type: string, pageId: string, content: object, row: Record<string, string | null> = {}) =>
  db.insert("blocks", { id, type, page_id: pageId, content: JSON.stringify(content), ...row });

beforeEach(() => {
  db = openTestDatabase();
  for (const name of ["work", "home", "read"]) db.insert("tags", { id: name, user_id: "u", name, color: "sky" });
  page("system-events", { properties: '{"kind":"event"}' });
  page("system-bookmarks", { properties: '{"kind":"bookmark"}' });
  page("system-highlights", { properties: '{"kind":"highlight"}' });

  task("t-open", { due_date: "2026-12-30" });
  task("t-done", { state: "completed", completed_at: "2026-12-20" });
  page("n-1");
  block("b-1", "bookmark", "system-bookmarks", { url: "https://example.com", addedAt: "2026-05-01" });
  block("h-1", "highlight", "system-highlights", { at: "2026-12-26", title: "h" });
  tagWith("t-open", "task", "work", "home");
  tagWith("t-done", "task", "work");
  tagWith("n-1", "note", "work", "home", "read");
  tagWith("b-1", "bookmark", "home");
  tagWith("h-1", "highlight", "work");
});

const usage = async () => foldTagUsage(await all<{ tag_id: string; kind: string; n: number }>({ sql: TAG_USAGE_SQL, params: [] }));

describe("how much each tag holds", () => {
  it("counts per tag, split by kind", async () => {
    const counts = await usage();
    expect(counts.get("work")).toEqual({ total: 4, byKind: { task: 2, note: 1, highlight: 1 } });
    expect(counts.get("home")).toEqual({ total: 3, byKind: { task: 1, note: 1, bookmark: 1 } });
  });

  it("counts an item once when two devices each linked the same tag to it", async () => {
    tagWith("t-open", "task", "work");
    expect((await usage()).get("work")?.byKind.task).toBe(2);
    expect(await ids(taggedRowsQuery("task", ["work"]))).toEqual(["t-open", "t-done"]);
  });
});

it("previews a note by its first line, not one nested in it that ranks the same", async () => {
  block("nested", "text", "n-1", { text: "inside" }, { parent_block_id: "z-first", sort_rank: "0|hzzzzz:" });
  block("z-first", "text", "n-1", { text: "first" }, { sort_rank: "0|hzzzzz:" });
  const [note] = await all<{ preview_content: string }>(taggedRowsQuery("note", ["read"]));
  expect(JSON.parse(note.preview_content)).toEqual({ text: "first" });
});

describe("what does not count", () => {
  const hidden = async (kind: "task" | "note" | "bookmark" | "highlight" | "event", id: string) => {
    expect(await ids(taggedRowsQuery(kind, ["work"]))).not.toContain(id);
    const counts = await all<{ kind: string; n: number }>(kindCountsQuery(["work"]));
    expect(counts.reduce((sum, row) => sum + row.n, 0)).toBe(4);
    expect((await usage()).get("work")?.total).toBe(4);
  };

  it("a task in the trash", async () => {
    task("t-x", { state: "trashed" });
    tagWith("t-x", "task", "work");
    await hidden("task", "t-x");
  });

  it("a subtask whose task is in the trash", async () => {
    task("t-parent", { state: "trashed" });
    task("t-x", { parent_id: "t-parent" });
    tagWith("t-x", "task", "work");
    await hidden("task", "t-x");
  });

  it("a note in the trash", async () => {
    page("n-x", { deleted_at: "2026-12-01" });
    tagWith("n-x", "note", "work");
    await hidden("note", "n-x");
  });

  it("a block in the trash, or on a page in the trash", async () => {
    block("b-x", "bookmark", "system-bookmarks", {}, { deleted_at: "2026-12-01" });
    tagWith("b-x", "bookmark", "work");
    await hidden("bookmark", "b-x");

    page("gone", { deleted_at: "2026-12-01" });
    block("e-x", "event", "gone", {});
    tagWith("e-x", "event", "work");
    await hidden("event", "e-x");
  });

  it("a link left behind by an item that no longer exists", async () => {
    tagWith("nothing", "task", "work");
    await hidden("task", "nothing");
  });
});

describe("narrowing", () => {
  it("keeps only what carries every tag", async () => {
    expect(await ids(taggedRowsQuery("task", ["work", "home"]))).toEqual(["t-open"]);
    expect(await ids(taggedRowsQuery("task", ["work", "home", "read"]))).toEqual([]);
    expect(await ids(taggedRowsQuery("note", ["work", "home", "read"]))).toEqual(["n-1"]);
    expect(await all(kindCountsQuery(["work", "home"]))).toEqual(
      expect.arrayContaining([{ kind: "task", n: 1 }, { kind: "note", n: 1 }]),
    );
  });

  it("offers the other tags on what is left, with what each would leave", async () => {
    expect(await all(coTagsQuery(["work"]))).toEqual([{ tag_id: "home", n: 2 }, { tag_id: "read", n: 1 }]);
    expect(await all(coTagsQuery(["work", "home"]))).toEqual([{ tag_id: "read", n: 1 }]);
  });

  it("does not offer a tag that was deleted", async () => {
    tagWith("t-open", "task", "deleted-tag");
    expect((await all<{ tag_id: string }>(coTagsQuery(["work"]))).map((row) => row.tag_id)).not.toContain("deleted-tag");
  });
});

describe("rows", () => {
  it("caps a group, and gives all of it without a cap", async () => {
    for (let i = 0; i < 5; i++) {
      task(`t-${i}`);
      tagWith(`t-${i}`, "task", "work");
    }
    expect(await ids(taggedRowsQuery("task", ["work"], 3))).toHaveLength(3);
    expect(await ids(taggedRowsQuery("task", ["work"]))).toHaveLength(7);
  });

  it("puts tasks still to do first, soonest due, and finished ones last", async () => {
    task("t-sooner", { due_date: "2026-12-28" });
    task("t-undated");
    for (const id of ["t-sooner", "t-undated"]) tagWith(id, "task", "work");
    expect(await ids(taggedRowsQuery("task", ["work"]))).toEqual(["t-sooner", "t-open", "t-undated", "t-done"]);
  });

  it("carries every tag of a row, and a task's steps", async () => {
    task("s-1", { parent_id: "t-open", state: "completed" });
    task("s-2", { parent_id: "t-open" });
    task("s-3", { parent_id: "t-open", state: "trashed" });
    const [row] = await all<{ tag_ids: string; steps: number; steps_done: number }>(taggedRowsQuery("task", ["work"]));
    expect(row.tag_ids.split(",").sort()).toEqual(["home", "work"]);
    expect(row).toMatchObject({ steps: 2, steps_done: 1 });
  });

  it("reads an event's log from what it tracks", async () => {
    block("e-own", "event", "system-events", { title: "own" });
    block("e-other", "event", "system-events", { title: "other", subjectId: "b-1" });
    block("e-new", "event", "system-events", { title: "new" });
    for (const id of ["e-own", "e-other", "e-new"]) tagWith(id, "event", "read");
    const log = (id: string, subjectId: string, at: string, row = {}) => block(id, "occurrence", "system-events", { subjectId, at }, row);
    log("o-1", "e-own", "2026-12-01T00:00:00Z");
    log("o-2", "e-own", "2026-12-10T00:00:00Z");
    log("o-3", "e-own", "2026-12-25T00:00:00Z", { deleted_at: "2026-12-26" });
    log("o-4", "b-1", "2026-12-20T00:00:00Z");

    expect(await all(taggedRowsQuery("event", ["read"]))).toMatchObject([
      { id: "e-other", log_count: 1, last_at: "2026-12-20T00:00:00Z" },
      { id: "e-own", log_count: 2, first_at: "2026-12-01T00:00:00Z", last_at: "2026-12-10T00:00:00Z" },
      { id: "e-new", log_count: null },
    ]);
  });
});

describe("a row's detail", () => {
  const now = new Date(2026, 11, 27, 12);
  const base = { state: "pending", due_date: null, completed_at: null, steps: 0, steps_done: 0 };
  const due = (y: number, m: number, d: number) => new Date(y, m, d).toISOString();

  it("says when a task is due, and marks a late one", () => {
    expect(taskDetail({ ...base, due_date: due(2026, 11, 27) }, now)).toEqual({ text: "Due today", late: false });
    expect(taskDetail({ ...base, due_date: due(2026, 11, 28) }, now).text).toBe("Due tomorrow");
    expect(taskDetail({ ...base, due_date: due(2027, 0, 1) }, now).text).toBe("Due in 5 days");
    expect(taskDetail({ ...base, due_date: due(2027, 1, 20) }, now).text).toBe("Due 20 February 2027");
    expect(taskDetail({ ...base, due_date: due(2026, 11, 26) }, now)).toEqual({ text: "Overdue", late: true });
  });

  it("counts steps, and says when a finished task was done", () => {
    expect(taskDetail({ ...base, steps: 12, steps_done: 9, due_date: due(2026, 11, 27) }, now).text).toBe("9 of 12, due today");
    expect(taskDetail(base, now).text).toBe("To do");
    // A finished task is not late, whatever its due date was.
    expect(taskDetail({ ...base, state: "completed", due_date: due(2026, 0, 1), completed_at: due(2026, 11, 20) }, now)).toEqual({ text: "Done 20 December", late: false });
  });

  it("reads a highlight's day as a local day", () => {
    expect(highlightDetail("2026-12-26", now)).toBe("26 December");
    expect(highlightDetail("2025-12-26", now)).toBe("26 December 2025");
  });
});

describe("the address", () => {
  it("round-trips a view, and drops what makes no sense", () => {
    const href = tagHref("work", { with: ["home", "read"], kind: "note" });
    const url = new URL(href, "https://dash.test");
    expect(tagIdFromPath(url.pathname)).toBe("work");
    expect(parseTagView(url.searchParams, "work")).toEqual({ with: ["home", "read"], kind: "note" });
    expect(parseTagView(new URLSearchParams("with=work,home,home,&kind=nonsense"), "work")).toEqual({ with: ["home"], kind: null });
    expect(tagHref("work")).toBe("/tags/work");
    expect(tagIdFromPath("/tags")).toBeNull();
  });
});

it("reads a tag's id off a broken address without throwing", () => {
  expect(tagIdFromPath("/tags/%E0")).toBe("%E0");
  expect(tagIdFromPath("/tags/a%20b")).toBe("a b");
  expect(tagIdFromPath("/tags")).toBeNull();
});
