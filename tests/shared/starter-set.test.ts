import { beforeEach, describe, expect, it, vi } from "vitest";

import { openTestDatabase } from "../tags/sqlite.helpers";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("../tags/sqlite.helpers").openTestDatabase> }));
vi.mock("@/lib/powersync/db", () => ({ get db() { return h.db; } }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "user-1", cachedUserIdOrNull: () => "user-1" }));

import { articleId } from "@/lib/bookmarks/article";
import { createEvent } from "@/lib/events/events";
import { createQuote } from "@/lib/quotes/quotes";
import { isStarterSql, starterId, TRIED_SQL } from "@/lib/shared/starter-id";
import { addExamples, removeStarterSet, STARTER_SET_SQL } from "@/lib/shared/starter-set";
import { createTask } from "@/lib/tasks/create-task";
import { addStarters } from "@/lib/tracker/starters";

const store = new Map<string, string>();
const rows = <T = Record<string, unknown>>(sql: string) => h.db.getAll<T>(sql);
const count = async (from: string) => (await rows<{ n: number }>(`SELECT COUNT(*) AS n FROM ${from}`))[0].n;

beforeEach(() => {
  store.clear();
  vi.stubGlobal("window", { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } });
  h.db = openTestDatabase();
});

describe("the starter set", () => {
  it("gives what Dash makes an id of its own kind, still a real uuid", async () => {
    const id = starterId();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(starterId()).not.toBe(id);
    expect(await rows(`SELECT '${id}' AS id WHERE ${isStarterSql(`'${id}'`)}`)).toHaveLength(1);
    expect(await rows(`SELECT 1 WHERE ${isStarterSql(`'${crypto.randomUUID()}'`)}`)).toHaveLength(0);
  });

  it("puts an example in each app, once, all under one tag", async () => {
    expect(await addExamples()).toBe(true);
    expect(await addExamples()).toBe(false);
    expect(await count("tasks")).toBe(3);
    expect(await count("blocks WHERE type = 'bookmark'")).toBe(2);
    expect(await count("blocks WHERE type = 'quote'")).toBe(2);
    expect(await count("blocks WHERE type = 'event'")).toBe(1);
    expect(await count("blocks WHERE type = 'occurrence'")).toBe(4);
    expect(await count("pages WHERE json_extract(properties, '$.kind') IS NULL")).toBe(1);
    expect(await count("entity_tags")).toBe(7);
    // The note's link to the first task is a real one.
    expect(await count("edges e JOIN tasks t ON t.id = e.target_id")).toBe(2);
    expect(await count("time_logs")).toBe(0);
  });

  it("ticks nothing in the Get started list, which waits for the person's own", async () => {
    await addStarters();
    await addExamples();
    expect((await rows(TRIED_SQL))[0]).toEqual({ task: 0, hours: 0, mood: 0, note: 0, kept: 0, event: 0, tag: 0, link: 0 });
    // The example tag on a thing of their own is a tag they put there.
    const [tag] = await rows<{ id: string }>("SELECT id FROM tags");
    await createTask({ title: "Mine", tags: [tag.id] });
    await createQuote({ text: "Mine" });
    await createEvent({ title: "Mine" });
    expect((await rows(TRIED_SQL))[0]).toEqual({ task: 1, hours: 0, mood: 0, note: 0, kept: 1, event: 1, tag: 1, link: 0 });
  });

  it("is all gone in one go, and leaves what the person made", async () => {
    await addStarters();
    await addExamples();
    const mine = await createTask({ title: "Mine" });
    await h.db.execute("UPDATE tasks SET title = 'Changed' WHERE title LIKE 'Open this%'");
    await h.db.execute("UPDATE blocks SET deleted_at = '2026-01-01' WHERE type = 'quote'");
    expect((await rows(STARTER_SET_SQL))[0]).toEqual({ examples: 9, removable: 20 });

    await removeStarterSet();
    expect(await rows("SELECT id FROM tasks")).toEqual([{ id: mine }]);
    // Each app's own hidden page stays, with its one empty block.
    for (const table of ["blocks WHERE type != 'text'", `blocks WHERE ${isStarterSql()}`, "tags", "entity_tags", "edges", "activity_types", "moods"]) expect(await count(table), table).toBe(0);
    expect(await count("pages WHERE json_extract(properties, '$.kind') IS NULL")).toBe(0);
    expect((await rows(STARTER_SET_SQL))[0]).toEqual({ examples: 0, removable: 0 });
    expect(store.get("starters-declined")).toBe("1");
  });

  it("takes what was added to an example along with it", async () => {
    await addExamples();
    const [task] = await rows<{ id: string }>("SELECT id FROM tasks WHERE title LIKE 'Open this%'");
    const [note] = await rows<{ id: string }>("SELECT id FROM pages WHERE title LIKE 'A first look%'");
    const [bookmark] = await rows<{ id: string }>("SELECT id FROM blocks WHERE type = 'bookmark'");
    // A subtask, a new line and a picture in the note, and the bookmark's saved page.
    await h.db.execute("INSERT INTO tasks (id, parent_id, title) VALUES ('sub', ?, 'Mine')", [task.id]);
    await h.db.execute("INSERT INTO blocks (id, page_id, type, content) VALUES ('line', ?, 'text', '{}')", [note.id]);
    await h.db.execute("INSERT INTO attachments (id, page_id, file_path) VALUES ('picture', ?, 'x')", [note.id]);
    await h.db.execute("INSERT INTO blocks (id, type, content) VALUES (?, 'article', '{}')", [articleId(bookmark.id)]);
    // A quote taken from that page is the person's own.
    const quote = await createQuote({ text: "Mine", bookmarkId: bookmark.id });

    await removeStarterSet();
    expect(await count("tasks")).toBe(0);
    expect(await count("attachments")).toBe(0);
    expect(await rows("SELECT id FROM blocks WHERE id IN ('line') OR type IN ('article', 'quote')")).toEqual([{ id: quote }]);
  });

  it("keeps the activities and moods that days were logged with", async () => {
    await addStarters();
    await h.db.execute("INSERT INTO time_logs (id, activity_name) VALUES ('l', 'Exercise')");
    await h.db.execute("INSERT INTO daily_ratings (id, score) VALUES ('r', 4)");
    await removeStarterSet();
    expect(await rows("SELECT name FROM activity_types")).toEqual([{ name: "Exercise" }]);
    expect(await count("moods")).toBe(5);
  });

  it("uses a tag of that name the person has, and never takes it away", async () => {
    await h.db.execute("INSERT INTO tags (id, name) VALUES ('mine', 'example')");
    await addExamples();
    expect(await count("entity_tags WHERE tag_id = 'mine'")).toBe(7);
    await removeStarterSet();
    expect(await rows("SELECT id FROM tags")).toEqual([{ id: "mine" }]);
  });
});
