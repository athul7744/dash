import { addDays, format, isValid, parseISO, startOfDay, sub } from "date-fns";

import type { PropertyDefinitionRow } from "@/hooks/use-property-definitions";
import type { QueryBlockConfig, QueryFilterCondition, QueryFilterOperator } from "@/lib/notes/query-block";
import { BUILT_IN_PROPERTIES } from "@/lib/notes/query-block";
import { escapeLike } from "@/lib/search/match-query";
import type { PropertyType } from "@/components/notes/page/types";

export type QueryResultRow = {
  id: string;
  title: string;
  properties: string | null;
  created_at: string | null;
  updated_at: string | null;
};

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

const BUILT_IN_COLUMNS = new Map([
  ["__title__", "title"],
  ["__created_at__", "created_at"],
  ["__updated_at__", "updated_at"],
]);

/** The SQL that reads a property, or null for one that is gone. Only a known id goes into the SQL, so a saved query can't put its own in. */
function propertyColumn(propertyId: string, definitions: PropertyDefinitionRow[]): string | null {
  const builtIn = BUILT_IN_COLUMNS.get(propertyId);
  if (builtIn) return builtIn;
  const def = definitions.find((d) => d.id === propertyId);
  if (!def) return null;
  // `custom` is an object, or on old notes the text of one.
  const value = `json_extract(CASE WHEN json_valid(json_extract(properties, '$.custom')) THEN json_extract(properties, '$.custom') END, '$."${def.id}"')`;
  // A number is saved as one, or in an older version's table as text.
  return def.type === "number" ? `CAST(${value} AS REAL)` : value;
}

/** The notes a query shows. `now` is the moment "within the last…" counts back from. */
export function buildQuerySQL(config: QueryBlockConfig, definitions: PropertyDefinitionRow[], now = new Date()): { sql: string; params: unknown[] } {
  // Leave out the trash, and the pages a feature owns (the journal and so on): see system-pages.ts.
  const whereClauses: string[] = ["json_extract(properties, '$.kind') IS NULL", "deleted_at IS NULL"];
  const params: unknown[] = [];

  for (const filter of config.filters) {
    const clause = buildFilterClause(filter, definitions, params, now);
    if (clause) whereClauses.push(clause);
  }

  // A sort on something that can't be sorted by (tags, a deleted property) falls back to the newest first.
  const sortColumn = config.sort ? propertyColumn(config.sort.propertyId, definitions) : null;
  const order = sortColumn ? `${sortColumn} ${config.sort?.direction === "desc" ? "DESC" : "ASC"}` : "updated_at DESC";
  params.push(config.limit ?? 20);

  return { sql: `SELECT id, title, properties, created_at, updated_at FROM pages WHERE ${whereClauses.join(" AND ")} ORDER BY ${order} LIMIT ?`, params };
}

const DURATION_UNITS = { d: "days", w: "weeks", m: "months", y: "years" } as const;

function buildFilterClause(filter: QueryFilterCondition, definitions: PropertyDefinitionRow[], params: unknown[], now: Date): string | null {
  const { propertyId, operator } = filter;
  // Until it is filled in, a filter leaves the list alone.
  if (!isFilterReady(filter)) return null;
  let value = filter.value;
  // One choice, from before a filter could hold several.
  if ((operator === "is_any" || operator === "is_none") && typeof value === "string") value = [value];

  if (propertyId === "__tags__") {
    // Tag membership lives in entity_tags (entity_kind = 'note'), keyed by page id.
    const tagged = "SELECT entity_id FROM entity_tags WHERE entity_kind = 'note'";
    switch (operator) {
      case "is_any":
      case "is_none":
        if (!Array.isArray(value)) return null;
        params.push(...value);
        return `id ${operator === "is_any" ? "IN" : "NOT IN"} (${tagged} AND tag_id IN (${value.map(() => "?").join(",")}))`;
      case "is_empty":
        return `id NOT IN (${tagged})`;
      case "is_not_empty":
        return `id IN (${tagged})`;
      default:
        return null;
    }
  }

  const col = propertyColumn(propertyId, definitions);
  if (!col) return null;
  // created_at and updated_at hold a moment; a date property holds a day.
  const isMoment = propertyId === "__created_at__" || propertyId === "__updated_at__";
  if (getPropertyType(propertyId, definitions) === "number" && filterNeedsValue(operator)) {
    // Typed as text here.
    value = Number(value);
    if (Number.isNaN(value)) return null;
  }

  switch (operator) {
    case "contains":
      params.push(`%${escapeLike(String(value))}%`);
      return `${col} LIKE ? ESCAPE '\\'`;
    case "not_contains":
      // Include pages missing the property (NULL NOT LIKE is NULL, not true).
      params.push(`%${escapeLike(String(value))}%`);
      return `(${col} IS NULL OR ${col} NOT LIKE ? ESCAPE '\\')`;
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
    case "is_after": {
      const isBefore = operator === "is_before";
      if (!isMoment) {
        params.push(value);
        return `${col} ${isBefore ? "<" : ">"} ?`;
      }
      // A moment against a day of the user's own clock: before the day starts, or once it is over.
      const day = parseISO(String(value));
      if (!isValid(day)) return null;
      params.push((isBefore ? day : addDays(day, 1)).toISOString());
      return `${col} ${isBefore ? "<" : ">="} ?`;
    }
    case "is_within": {
      // value is like "7d", "2w", "1m", "1y"
      const duration = parseDuration(String(value));
      if (!duration) return null;
      // Whole days of the user's own clock, so the first of them counts from its morning.
      const from = startOfDay(sub(now, { [DURATION_UNITS[duration.unit]]: duration.amount }));
      params.push(isMoment ? from.toISOString() : format(from, "yyyy-MM-dd"));
      return `${col} >= ?`;
    }
    case "is_checked":
      // Checkbox values are stored as JSON booleans, so json_extract yields 1/0,
      // not the string 'true'. Accept the legacy string form too.
      return `${col} IN (1, 'true')`;
    case "is_unchecked":
      return `(${col} IS NULL OR ${col} NOT IN (1, 'true'))`;
    case "is_any":
    case "is_none": {
      if (!Array.isArray(value)) return null;
      params.push(...value);
      const placeholders = value.map(() => "?").join(", ");
      // Include pages missing the property (NULL NOT IN is NULL, not true).
      return operator === "is_any" ? `${col} IN (${placeholders})` : `(${col} IS NULL OR ${col} NOT IN (${placeholders}))`;
    }
    default:
      return null;
  }
}

/** "7d", "2w", "1m" or "1y", taken apart. */
export function parseDuration(value: string | undefined | null): { amount: number; unit: "d" | "w" | "m" | "y" } | null {
  const match = value?.match(/^(\d+)([dwmy])$/);
  return match ? { amount: parseInt(match[1], 10), unit: match[2] as "d" | "w" | "m" | "y" } : null;
}
