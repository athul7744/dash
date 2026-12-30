/// <reference types="vitest/globals" />

const executed: { sql: string; params: unknown[] }[] = [];

vi.mock("@/lib/powersync/db", () => ({
  db: {
    execute: vi.fn((sql: string, params: unknown[] = []) => {
      executed.push({ sql, params });
      return Promise.resolve(undefined);
    }),
    getAll: vi.fn(async () => [] as unknown[]),
  },
}));
vi.mock("@/lib/shared/debounced-update", () => ({ SQL_UTC_NOW_EXPRESSION: "NOW()" }));

const deleteBookmark = vi.fn((..._a: unknown[]) => Promise.resolve());
const deleteQuote = vi.fn((..._a: unknown[]) => Promise.resolve());
const deleteEvent = vi.fn((..._a: unknown[]) => Promise.resolve());
const deleteNotePage = vi.fn((..._a: unknown[]) => Promise.resolve());
const deleteEntityEdges = vi.fn((..._a: unknown[]) => Promise.resolve());
const deleteEntityTags = vi.fn((..._a: unknown[]) => Promise.resolve());
const deleteSubjectOccurrences = vi.fn((..._a: unknown[]) => Promise.resolve());

vi.mock("@/lib/bookmarks/bookmarks", () => ({ deleteBookmark: (...a: unknown[]) => deleteBookmark(...a) }));
vi.mock("@/lib/quotes/quotes", () => ({ deleteQuote: (...a: unknown[]) => deleteQuote(...a) }));
vi.mock("@/lib/events/events", () => ({
  deleteEvent: (...a: unknown[]) => deleteEvent(...a),
  deleteSubjectOccurrences: (...a: unknown[]) => deleteSubjectOccurrences(...a),
}));
vi.mock("@/lib/notes/notes", () => ({ deleteNotePage: (...a: unknown[]) => deleteNotePage(...a) }));
vi.mock("@/lib/links/links", () => ({ deleteEntityEdges: (...a: unknown[]) => deleteEntityEdges(...a) }));
vi.mock("@/lib/tags/entity-tags", () => ({ deleteEntityTags: (...a: unknown[]) => deleteEntityTags(...a) }));

import {
  softDeleteEntity,
  restoreEntity,
  restoreEntities,
  purgeEntity,
  purgeEntities,
  cascadeOccurrences,
} from "@/lib/shared/trash";
import { db } from "@/lib/powersync/db";
import { openTestDatabase } from "../tags/sqlite.helpers";

beforeEach(() => {
  executed.length = 0;
  vi.clearAllMocks();
});

const sqlsMatching = (needle: string) => executed.filter((e) => e.sql.includes(needle));

describe("softDeleteEntity", () => {
  it("stamps deleted_at + updated_at on a block entity and cascades occurrences", async () => {
    await softDeleteEntity("bookmark", "b1");
    const blockUpdate = sqlsMatching("UPDATE blocks SET deleted_at = NOW()").find((e) => e.sql.includes("WHERE id = ?"));
    expect(blockUpdate).toBeTruthy();
    expect(blockUpdate!.sql).toContain("updated_at = NOW()");
    expect(blockUpdate!.params).toEqual(["b1"]);
    // Occurrence cascade: sets deleted_at on this subject's still-live occurrences.
    const occ = sqlsMatching("type = 'occurrence'").find((e) => e.sql.includes("deleted_at IS NULL"));
    expect(occ).toBeTruthy();
    expect(occ!.params).toEqual(["b1"]);
  });

  it("soft-deletes a note via the pages table", async () => {
    await softDeleteEntity("note", "n1");
    const pageUpdate = sqlsMatching("UPDATE pages SET deleted_at = NOW()")[0];
    expect(pageUpdate.params).toEqual(["n1"]);
  });

  it("trashes a task via state, cascading subtasks in one statement", async () => {
    await softDeleteEntity("task", "t1");
    const taskUpdate = sqlsMatching("UPDATE tasks SET state = 'trashed'")[0];
    expect(taskUpdate.sql).toContain("WHERE id = ? OR parent_id = ?");
    expect(taskUpdate.params).toEqual(["t1", "t1"]);
  });
});

describe("restoreEntity", () => {
  it("clears deleted_at on a block and its occurrences", async () => {
    await restoreEntity("event", "e1");
    expect(sqlsMatching("UPDATE blocks SET deleted_at = NULL").some((e) => e.params[0] === "e1")).toBe(true);
    const occ = sqlsMatching("type = 'occurrence'").find((e) => e.sql.includes("deleted_at IS NOT NULL"));
    expect(occ!.params).toEqual(["e1"]);
  });

  it("brings a finished task back finished, and leaves alone what wasn't in the trash", async () => {
    await restoreEntity("task", "t1");
    const { sql, params } = sqlsMatching("UPDATE tasks")[0];
    const real = openTestDatabase();
    const add = "INSERT INTO tasks (id, parent_id, state, completed_at) VALUES (?, ?, ?, ?)";
    await real.execute(add, ["t1", null, "trashed", null]);
    await real.execute(add, ["done", "t1", "trashed", "2026-12-01T10:00:00.000Z"]);
    await real.execute(add, ["other", "t1", "in_progress", null]);
    await real.execute(add, ["elsewhere", null, "trashed", null]);
    await real.execute(sql.replaceAll("NOW()", "'now'"), params as string[]);
    expect(await real.getAll("SELECT id, state FROM tasks ORDER BY id")).toEqual([
      { id: "done", state: "completed" },
      { id: "elsewhere", state: "trashed" },
      { id: "other", state: "in_progress" },
      { id: "t1", state: "pending" },
    ]);
  });
});

describe("cascadeOccurrences", () => {
  it("only touches still-live rows when hiding, still-flagged rows when restoring", async () => {
    await cascadeOccurrences("s1", true);
    expect(executed[0].sql).toContain("deleted_at IS NULL");
    executed.length = 0;
    await cascadeOccurrences("s1", false);
    expect(executed[0].sql).toContain("deleted_at IS NOT NULL");
  });
});

describe("purgeEntity", () => {
  it("delegates each kind to its existing hard-delete", async () => {
    await purgeEntity("bookmark", "b");
    expect(deleteBookmark).toHaveBeenCalledWith("b");
    await purgeEntity("quote", "q");
    expect(deleteQuote).toHaveBeenCalledWith("q");
    await purgeEntity("event", "e");
    expect(deleteEvent).toHaveBeenCalledWith("e");
    await purgeEntity("note", "n");
    expect(deleteNotePage).toHaveBeenCalledWith("n");
  });

  it("hard-deletes a task with its subtasks and full fan-out", async () => {
    (db.getAll as ReturnType<typeof vi.fn>).mockResolvedValueOnce([{ id: "c1" }, { id: "c2" }]);
    await purgeEntity("task", "t");
    const del = sqlsMatching("DELETE FROM tasks")[0];
    expect(del.sql).toContain("WHERE id = ? OR parent_id = ?");
    expect(del.params).toEqual(["t", "t"]);
    // Fan-out runs for the root + both children.
    expect(deleteEntityEdges).toHaveBeenCalledTimes(3);
    expect(deleteSubjectOccurrences).toHaveBeenCalledTimes(3);
    expect(deleteEntityTags).toHaveBeenCalledTimes(3);
  });
});

describe("bulk actions", () => {
  it("purges every item, in the order given", async () => {
    // The Trash empties itself and deletes a selection through this, so the whole
    // list has to land — one straggler reads as a failed cleanup.
    await purgeEntities([
      { kind: "bookmark", id: "b1" },
      { kind: "quote", id: "q1" },
      { kind: "note", id: "n1" },
    ]);

    expect(deleteBookmark).toHaveBeenCalledWith("b1");
    expect(deleteQuote).toHaveBeenCalledWith("q1");
    expect(deleteNotePage).toHaveBeenCalledWith("n1");
  });

  it("restores every item", async () => {
    await restoreEntities([
      { kind: "event", id: "e1" },
      { kind: "task", id: "t1" },
    ]);

    expect(sqlsMatching("UPDATE blocks SET deleted_at = NULL").some((e) => e.params.includes("e1"))).toBe(true);
    expect(sqlsMatching("UPDATE tasks SET state = CASE")[0].params).toEqual(["t1", "t1"]);
  });

  it("does nothing for an empty list", async () => {
    await purgeEntities([]);
    await restoreEntities([]);
    expect(executed).toEqual([]);
    expect(deleteBookmark).not.toHaveBeenCalled();
  });
});
