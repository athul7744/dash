import { describe, it, expect } from "vitest";

import { buildQuerySQL, withOperator } from "@/components/notes/query-block-sql";
import type { QueryBlockConfig } from "@/lib/notes/query-block";
import type { PropertyDefinitionRow } from "@/hooks/use-property-definitions";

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
