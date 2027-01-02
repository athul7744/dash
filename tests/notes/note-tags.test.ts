/// <reference types="vitest/globals" />

/** The queries behind the tag bar, over a real database, against the same answers worked out by hand. */

vi.mock("@/lib/powersync/db", () => ({ db: {} }));

import { noteTagsQuery, taggedPagesQuery, type NoteTagCount } from "@/hooks/use-notes";

import { openTestDatabase, type TestDatabase } from "../tags/sqlite.helpers";

let db: TestDatabase;
beforeEach(() => {
  db = openTestDatabase();
  // a > b > c, and d. x and y are inside each other.
  for (const [id, parent_id] of [["a", null], ["b", "a"], ["c", "b"], ["d", null], ["x", "y"], ["y", "x"]]) db.insert("folders", { id: id!, name: id, parent_id });
  for (const [id, name] of [["t1", "walks"], ["t2", "Books"], ["t3", "apples"], ["t4", "unused"]]) db.insert("tags", { id, name, color: "sky" });
  const note = (id: string, folder_id: string | null, tags: string[], over: object = {}) => {
    db.insert("pages", { id, title: id, properties: "{}", folder_id, ...over });
    for (const tag of tags) db.insert("entity_tags", { id: `${id}-${tag}`, tag_id: tag, entity_id: id, entity_kind: "note" });
  };
  note("na", "a", ["t1"]);
  note("nb", "b", ["t1", "t2"]);
  note("nc", "c", ["t1", "t3"]);
  note("nd", "d", ["t2"]);
  note("nx", "x", ["t1"]);
  note("none", null, ["t1"]);
  note("gone", "deleted elsewhere", ["t3"]);
  note("trashed", "a", ["t1", "t2"], { deleted_at: "2026-01-01" });
  note("system", "a", ["t1"], { properties: '{"kind":"quote"}' });
  // A tag on something that is no note.
  db.insert("entity_tags", { id: "task", tag_id: "t4", entity_id: "a task", entity_kind: "task" });
});

const counts = (place: string | null) => db.all<NoteTagCount>(noteTagsQuery(place), place && place !== "all" && place !== "unfiled" ? [place] : []).map((tag) => `${tag.name} ${tag.count}`);
const having = (tag: string, place: string) => db.all<{ id: string }>(taggedPagesQuery(place), place === "all" || place === "unfiled" ? [tag] : [tag, place]).map((page) => page.id);

it("counts the tags of a place, most used first, then by name", () => {
  expect(counts(null)).toEqual(["walks 5", "apples 2", "Books 2"]);
  expect(counts("all")).toEqual(counts(null));
  expect(counts("a")).toEqual(["walks 3", "apples 1", "Books 1"]);
  expect(counts("c")).toEqual(["apples 1", "walks 1"]);
  expect(counts("unfiled")).toEqual(["apples 1", "walks 1"]);
  expect(counts("x")).toEqual(["walks 1"]);
});

it("gives the notes of a place that have a tag, at any depth", () => {
  expect(having("t1", "all")).toEqual(["na", "nb", "nc", "none", "nx"]);
  expect(having("t1", "a")).toEqual(["na", "nb", "nc"]);
  expect(having("t1", "b")).toEqual(["nb", "nc"]);
  expect(having("t1", "unfiled")).toEqual(["none"]);
  expect(having("t3", "unfiled")).toEqual(["gone"]);
  expect(having("t2", "c")).toEqual([]);
});
