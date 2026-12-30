import { describe, it, expect } from "vitest";

import { buildQuerySQL, withOperator } from "@/components/notes/query-block-sql";
import type { QueryBlockConfig } from "@/lib/notes/query-block";
import type { PropertyDefinitionRow } from "@/hooks/use-property-definitions";
import { openTestDatabase } from "../tags/sqlite.helpers";

const defs = [{ id: "prop-1" }, { id: "num", type: "number" }, { id: "sel", type: "select" }] as PropertyDefinitionRow[];
const build = (filters: QueryBlockConfig["filters"]) => buildQuerySQL({ filters, limit: 20 }, defs);

describe("buildQuerySQL filter correctness", () => {
  it("checkbox is_checked matches the JSON boolean 1 (and legacy 'true')", () => {
    expect(build([{ propertyId: "prop-1", operator: "is_checked" }]).sql).toContain("IN (1, 'true')");
  });

  it("checkbox is_unchecked includes NULL and non-truthy values", () => {
    const { sql } = build([{ propertyId: "prop-1", operator: "is_unchecked" }]);
    expect(sql).toContain("IS NULL OR");
    expect(sql).toContain("NOT IN (1, 'true')");
  });

  it("not_equals includes pages that are missing the property", () => {
    const { sql, params } = build([{ propertyId: "prop-1", operator: "not_equals", value: "Done" }]);
    expect(sql).toMatch(/IS NULL OR .* != \?/);
    expect(params).toContain("Done");
  });

  it("not_contains includes pages that are missing the property", () => {
    expect(build([{ propertyId: "prop-1", operator: "not_contains", value: "x" }]).sql).toMatch(
      /IS NULL OR .* NOT LIKE \?/,
    );
  });

  it("skips a filter whose custom property id is unknown (no SQL injection)", () => {
    const { sql, params } = build([{ propertyId: "'; DROP TABLE pages;--", operator: "equals", value: "x" }]);
    expect(sql).not.toContain("DROP TABLE");
    expect(sql).toContain("json_extract(properties, '$.kind') IS NULL");
    expect(params).toEqual([20]);
  });

  it("tags is_any matches membership in entity_tags", () => {
    const { sql, params } = build([{ propertyId: "__tags__", operator: "is_any", value: ["t1", "t2"] }]);
    expect(sql).toContain("id IN (SELECT entity_id FROM entity_tags WHERE entity_kind = 'note' AND tag_id IN (?,?))");
    expect(params).toEqual(expect.arrayContaining(["t1", "t2"]));
  });

  it("tags is_none excludes tagged pages (untagged pages pass via NOT IN)", () => {
    const { sql, params } = build([{ propertyId: "__tags__", operator: "is_none", value: ["t1"] }]);
    expect(sql).toContain("id NOT IN (SELECT entity_id FROM entity_tags WHERE entity_kind = 'note' AND tag_id IN (?))");
    expect(params).toContain("t1");
  });

  it("tags is_empty / is_not_empty use entity_tags membership", () => {
    expect(build([{ propertyId: "__tags__", operator: "is_empty", value: null }]).sql).toContain(
      "id NOT IN (SELECT entity_id FROM entity_tags WHERE entity_kind = 'note')",
    );
    expect(build([{ propertyId: "__tags__", operator: "is_not_empty", value: null }]).sql).toContain(
      "id IN (SELECT entity_id FROM entity_tags WHERE entity_kind = 'note')",
    );
  });
});

describe("filters as they are filled in", () => {
  it("leaves the list alone until a filter says something", () => {
    const all = build([]).sql;
    for (const value of [undefined, "", []]) {
      expect(build([{ propertyId: "__title__", operator: "contains", value }]).sql).toBe(all);
      expect(build([{ propertyId: "sel", operator: "is_any", value }]).sql).toBe(all);
    }
  });

  it("holds a number against a number", () => {
    const { sql, params } = build([{ propertyId: "num", operator: "gt", value: "9" }]);
    expect(sql).toMatch(/CAST\(json_extract.* AS REAL\) > \?/);
    expect(params[0]).toBe(9);
    expect(buildQuerySQL({ filters: [], sort: { propertyId: "num", direction: "asc" } }, defs).sql).toContain("ORDER BY CAST(");
  });

  it("applies one option saved before a filter could hold several, and lets notes without one through 'none of'", () => {
    expect(build([{ propertyId: "sel", operator: "is_any", value: "Done" }]).params).toEqual(["Done", 20]);
    expect(build([{ propertyId: "sel", operator: "is_none", value: ["Done"] }]).sql).toMatch(/IS NULL OR .* NOT IN \(\?\)/);
  });

  it("keeps the value when only the condition changes, where it still fits", () => {
    const change = (from: string, value: unknown, to: string) => withOperator({ propertyId: "x", operator: from as never, value }, to as never).value;
    expect(change("contains", "sea", "not_contains")).toBe("sea");
    expect(change("equals", "Done", "is_any")).toEqual(["Done"]);
    expect(change("is_any", ["Done", "Idea"], "equals")).toBe("Done");
    expect(change("is_before", "2026-01-01", "is_within")).toBe("7d");
    expect(change("is_within", "7d", "is_after")).toBeUndefined();
    expect(change("is_any", ["t1"], "is_empty")).toBeUndefined();
  });
});

describe("the notes a query finds, on real SQLite", () => {
  const definitions = [{ id: "due", type: "date" }, { id: "sel", type: "select" }, { id: "num", type: "number" }] as PropertyDefinitionRow[];
  // 10:00 on June 15, by the clock of whoever runs this.
  const now = new Date(2026, 5, 15, 10);
  const open = (pages: Record<string, { title?: string; custom?: unknown; created?: Date; updated?: string; deleted?: boolean }>) => {
    const sqlite = openTestDatabase();
    for (const [id, page] of Object.entries(pages)) {
      sqlite.insert("pages", {
        id,
        title: page.title ?? id,
        properties: JSON.stringify(page.custom === undefined ? {} : { custom: page.custom }),
        created_at: (page.created ?? now).toISOString(),
        updated_at: page.updated ?? "2026-01-01",
        deleted_at: page.deleted ? "2026-01-01" : null,
      });
    }
    return (config: Partial<QueryBlockConfig>) => {
      const { sql, params } = buildQuerySQL({ filters: [], ...config }, definitions, now);
      return sqlite.all<{ id: string }>(sql, params).map((row) => row.id);
    };
  };

  it("takes % and _ in 'contains' as the signs themselves", () => {
    const find = open({ sale: { title: "50% off" }, many: { title: "500 off" }, snake: { title: "a_b" }, plain: { title: "axb" } });
    expect(find({ filters: [{ propertyId: "__title__", operator: "contains", value: "50%" }] })).toEqual(["sale"]);
    expect(find({ filters: [{ propertyId: "__title__", operator: "contains", value: "a_b" }] })).toEqual(["snake"]);
    expect(find({ filters: [{ propertyId: "__title__", operator: "not_contains", value: "0%" }] }).sort()).toEqual(["many", "plain", "snake"]);
  });

  it("leaves out notes in the trash", () => {
    expect(open({ kept: {}, binned: { deleted: true } })({})).toEqual(["kept"]);
  });

  it("shows the newest first when the sort is on something that can't be sorted by", () => {
    const find = open({ old: { updated: "2026-01-01" }, fresh: { updated: "2026-03-01" }, middle: { updated: "2026-02-01" } });
    for (const propertyId of ["__tags__", "a property that is gone"]) {
      expect(find({ sort: { propertyId, direction: "asc" } })).toEqual(["fresh", "middle", "old"]);
    }
  });

  it("counts 'within the last' and 'after' in whole days of the local clock", () => {
    const find = open({
      yesterday: { custom: { due: "2026-06-14" }, created: new Date(2026, 5, 14, 0, 30) },
      before: { custom: { due: "2026-06-13" }, created: new Date(2026, 5, 13, 23) },
      today: { custom: { due: "2026-06-15" }, created: new Date(2026, 5, 15, 9) },
    });
    const ids = (filter: QueryBlockConfig["filters"][number]) => find({ filters: [filter] }).sort();
    expect(ids({ propertyId: "due", operator: "is_within", value: "1d" })).toEqual(["today", "yesterday"]);
    expect(ids({ propertyId: "__created_at__", operator: "is_within", value: "1d" })).toEqual(["today", "yesterday"]);
    expect(ids({ propertyId: "__created_at__", operator: "is_after", value: "2026-06-14" })).toEqual(["today"]);
    expect(ids({ propertyId: "__created_at__", operator: "is_before", value: "2026-06-14" })).toEqual(["before"]);
    expect(ids({ propertyId: "due", operator: "is_after", value: "2026-06-14" })).toEqual(["today"]);
    // A length of time left behind under a condition that wants a day.
    expect(ids({ propertyId: "__created_at__", operator: "is_before", value: "7d" })).toEqual(["before", "today", "yesterday"]);
  });

  it("reads the properties of an old note, saved as text", () => {
    const find = open({ old: { custom: JSON.stringify({ sel: "Done", num: "12" }) }, now: { custom: { sel: "Done", num: 7 } }, broken: { custom: "not json" } });
    expect(find({ filters: [{ propertyId: "sel", operator: "equals", value: "Done" }] }).sort()).toEqual(["now", "old"]);
    expect(find({ filters: [{ propertyId: "num", operator: "gt", value: "9" }] })).toEqual(["old"]);
    expect(find({ sort: { propertyId: "num", direction: "desc" } }).slice(0, 2)).toEqual(["old", "now"]);
  });

  it("skips a number filter that holds no number", () => {
    const find = open({ a: { custom: { num: 1 } }, b: {} });
    expect(find({ filters: [{ propertyId: "num", operator: "gt", value: "many" }] }).sort()).toEqual(["a", "b"]);
    expect(find({ filters: [{ propertyId: "num", operator: "is_empty" }] })).toEqual(["b"]);
  });
});
