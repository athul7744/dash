import type { PropertyDefinitionRow } from "@/hooks/use-property-definitions";
import type { QueryBlockConfig, QueryFilterCondition, QueryFilterOperator } from "@/lib/notes/query-block";
import { BUILT_IN_PROPERTIES } from "@/lib/notes/query-block";
import { decodeQueryConfig } from "@/lib/notes/query-block-content";
import type { PropertyType } from "@/components/notes/page/types";

export type QueryResultRow = {
  id: string;
  title: string;
  properties: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export function parseConfig(content: string | null | undefined): QueryBlockConfig {
  return decodeQueryConfig(content);
}

export function getPropertyType(propertyId: string, definitions: PropertyDefinitionRow[]): PropertyType | "title" | "date_meta" | "tags" {
  const builtin = BUILT_IN_PROPERTIES.find((p) => p.id === propertyId);
  if (builtin) return builtin.type;
  const def = definitions.find((d) => d.id === propertyId);
  if (def) return def.type as PropertyType;
  return "text";
}

export function getPropertyName(propertyId: string, definitions: PropertyDefinitionRow[]): string {
  const builtin = BUILT_IN_PROPERTIES.find((p) => p.id === propertyId);
  if (builtin) return builtin.name;
  const def = definitions.find((d) => d.id === propertyId);
  return def?.name ?? propertyId;
}

const NO_VALUE: QueryFilterOperator[] = ["is_empty", "is_not_empty", "is_checked", "is_unchecked"];

export const filterNeedsValue = (operator: QueryFilterOperator) => !NO_VALUE.includes(operator);

/** Whether a filter says enough to be applied. */
export function isFilterReady({ operator, value }: QueryFilterCondition): boolean {
  if (!filterNeedsValue(operator)) return true;
  return Array.isArray(value) ? value.length > 0 : value != null && value !== "";
}

/** The filter with another condition, keeping its value where that still makes sense. */
export function withOperator(filter: QueryFilterCondition, operator: QueryFilterOperator): QueryFilterCondition {
  const kind = (op: QueryFilterOperator) => (!filterNeedsValue(op) ? "none" : op === "is_within" ? "duration" : op === "is_any" || op === "is_none" ? "list" : "single");
  const [from, to] = [kind(filter.operator), kind(operator)];
  let value = filter.value;
  if (to === "none") value = undefined;
  else if (to === "duration") value = from === "duration" ? value : "7d";
  else if (from === "duration" || from === "none") value = undefined;
  else if (to === "list") value = Array.isArray(value) ? value : value ? [value] : [];
  else if (Array.isArray(value)) value = value[0];
  return { ...filter, operator, value };
}

/** Build SQL WHERE clause fragments from filter conditions */
export function buildQuerySQL(config: QueryBlockConfig, definitions: PropertyDefinitionRow[]): { sql: string; params: unknown[] } {
  // Exclude feature-owned "system pages" (weekly journal, etc.) — see system-pages.ts.
  const whereClauses: string[] = ["json_extract(properties, '$.kind') IS NULL"];
  const params: unknown[] = [];

  for (const filter of config.filters) {
    const clause = buildFilterClause(filter, definitions, params);
    if (clause) whereClauses.push(clause);
  }

  let sql = "SELECT id, title, properties, created_at, updated_at FROM pages";
  sql += " WHERE " + whereClauses.join(" AND ");

  // Sort
  if (config.sort) {
    const col = getSortColumn(config.sort.propertyId, definitions);
    if (col) {
      sql += ` ORDER BY ${col} ${config.sort.direction === "desc" ? "DESC" : "ASC"}`;
    }
  } else {
    sql += " ORDER BY updated_at DESC";
  }

  sql += ` LIMIT ?`;
  params.push(config.limit ?? 20);

  return { sql, params };
}

function getSortColumn(propertyId: string, definitions: PropertyDefinitionRow[]): string | null {
  if (propertyId === "__title__") return "title";
  if (propertyId === "__created_at__") return "created_at";
  if (propertyId === "__updated_at__") return "updated_at";
  const def = definitions.find((d) => d.id === propertyId);
  if (!def) return null;
  const col = `json_extract(properties, '$.custom."${def.id}"')`;
  return def.type === "number" ? `CAST(${col} AS REAL)` : col;
}

function buildFilterClause(filter: QueryFilterCondition, definitions: PropertyDefinitionRow[], params: unknown[]): string | null {
  const { propertyId, operator } = filter;
  // Until it is filled in, a filter leaves the list alone.
  if (!isFilterReady(filter)) return null;
  let value = filter.value;

  let col: string;
  if (propertyId === "__title__") col = "title";
  else if (propertyId === "__created_at__") col = "created_at";
  else if (propertyId === "__tags__") {
    // Tag membership lives in entity_tags (entity_kind = 'note'), keyed by page id.
    const memberOf = (n: number) =>
      `id IN (SELECT entity_id FROM entity_tags WHERE entity_kind = 'note' AND tag_id IN (${Array(n).fill("?").join(",")}))`;
    const hasAnyTag = `id IN (SELECT entity_id FROM entity_tags WHERE entity_kind = 'note')`;
    switch (operator) {
      case "is_any":
        if (Array.isArray(value) && value.length > 0) {
          value.forEach((v) => params.push(v));
          return memberOf(value.length);
        }
        return null;
      case "is_none":
        if (Array.isArray(value) && value.length > 0) {
          value.forEach((v) => params.push(v));
          return `id NOT IN (SELECT entity_id FROM entity_tags WHERE entity_kind = 'note' AND tag_id IN (${Array(value.length).fill("?").join(",")}))`;
        }
        return null;
      case "is_empty":
        return `id NOT IN (SELECT entity_id FROM entity_tags WHERE entity_kind = 'note')`;
      case "is_not_empty":
        return hasAnyTag;
      default:
        return null;
    }
  }
  else if (propertyId === "__updated_at__") col = "updated_at";
  else {
    // Validate the id against known definitions before interpolating it into the
    // JSON path (mirrors getSortColumn) — unknown/crafted ids are skipped, so a
    // stored config can't inject SQL through the property id.
    const def = definitions.find((d) => d.id === propertyId);
    if (!def) return null;
    col = `json_extract(properties, '$.custom."${def.id}"')`;
    if (def.type === "number") {
      // Typed as text here, saved as a number (or, in an older version's table, as text).
      col = `CAST(${col} AS REAL)`;
      value = Number(value);
    }
    // One choice, from before a filter could hold several.
    if ((operator === "is_any" || operator === "is_none") && typeof value === "string") value = [value];
  }

  switch (operator) {
    case "contains":
      params.push(`%${value}%`);
      return `${col} LIKE ?`;
    case "not_contains":
      // Include pages missing the property (NULL NOT LIKE is NULL, not true).
      params.push(`%${value}%`);
      return `(${col} IS NULL OR ${col} NOT LIKE ?)`;
    case "equals":
    case "is":
    case "eq":
      params.push(value);
      return `${col} = ?`;
    case "not_equals":
    case "neq":
      // Include pages missing the property (NULL != ? is NULL, not true).
      params.push(value);
      return `(${col} IS NULL OR ${col} != ?)`;
    case "gt":
      params.push(value);
      return `${col} > ?`;
    case "lt":
      params.push(value);
      return `${col} < ?`;
    case "gte":
      params.push(value);
      return `${col} >= ?`;
    case "lte":
      params.push(value);
      return `${col} <= ?`;
    case "is_empty":
      return `(${col} IS NULL OR ${col} = '')`;
    case "is_not_empty":
      return `(${col} IS NOT NULL AND ${col} != '')`;
    case "is_before":
      params.push(value);
      return `${col} < ?`;
    case "is_after":
      params.push(value);
      return `${col} > ?`;
    case "is_within": {
      // value is like "7d", "2w", "1m", "1y"
      const duration = parseDuration(value as string);
      if (!duration) return null;
      params.push(duration.sqlModifier);
      return `${col} >= datetime('now', ?)`;
    }
    case "is_checked":
      // Checkbox values are stored as JSON booleans, so json_extract yields 1/0,
      // not the string 'true'. Accept the legacy string form too.
      return `${col} IN (1, 'true')`;
    case "is_unchecked":
      return `(${col} IS NULL OR ${col} NOT IN (1, 'true'))`;
    case "is_any":
      if (Array.isArray(value) && value.length > 0) {
        const placeholders = value.map(() => "?").join(", ");
        params.push(...value);
        return `${col} IN (${placeholders})`;
      }
      return null;
    case "is_none":
      if (Array.isArray(value) && value.length > 0) {
        const placeholders = value.map(() => "?").join(", ");
        params.push(...value);
        return `(${col} IS NULL OR ${col} NOT IN (${placeholders}))`;
      }
      return null;
    default:
      return null;
  }
}

// --- Duration helpers ---

type ParsedDuration = { amount: number; unit: "d" | "w" | "m" | "y"; sqlModifier: string };

export function parseDuration(value: string | undefined | null): ParsedDuration | null {
  if (!value) return null;
  const match = value.match(/^(\d+)([dwmy])$/);
  if (!match) return null;
  const amount = parseInt(match[1], 10);
  const unit = match[2] as "d" | "w" | "m" | "y";
  const sqlModifier = durationToSQLite(amount, unit);
  return { amount, unit, sqlModifier };
}

function durationToSQLite(amount: number, unit: "d" | "w" | "m" | "y"): string {
  switch (unit) {
    case "d": return `-${amount} days`;
    case "w": return `-${amount * 7} days`;
    case "m": return `-${amount} months`;
    case "y": return `-${amount} years`;
  }
}
