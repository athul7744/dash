import { db } from '@/lib/powersync/db';
import { serializeNoteDocument } from '@/lib/notes/notes-content';
import type { JsonValue } from '@/lib/shared/types';

const DEBOUNCE_MS = 1000;
type SQLValue = string | number | null;
const TABLES_WITH_UPDATED_AT = new Set(['tasks', 'pages', 'blocks']);
export const SQL_UTC_NOW_EXPRESSION = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
type SQLValueComparator = (currentValue: SQLValue, nextValue: SQLValue) => boolean;

type AfterFlushCallback = () => Promise<void> | void;

interface DebouncedUpdateOptions {
  debounceMs?: number;
  afterFlush?: AfterFlushCallback;
}

function getPendingUpdateKey(table: string, id: string) {
  return `${table}:${id}`;
}

/** One key inside a JSON column. An `undefined` value removes it. */
type JsonEdit = { path: string[]; value: JsonValue | undefined };

interface PendingUpdate {
  id: string;
  table: string;
  fields: Record<string, SQLValue>;
  /** Edits to single keys of JSON columns: by column, then by path. */
  jsonEdits: Record<string, Map<string, JsonEdit>>;
  debounceMs: number;
  afterFlush?: AfterFlushCallback;
  timer: ReturnType<typeof setTimeout>;
}

const pendingUpdates = new Map<string, PendingUpdate>();

function normalizeJsonValueForComparison(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeJsonValueForComparison(item));
  }

  if (value && typeof value === 'object') {
    const sortedEntries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right));
    return Object.fromEntries(
      sortedEntries.map(([key, nestedValue]) => [key, normalizeJsonValueForComparison(nestedValue)])
    );
  }

  return value;
}

function parseJsonString(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function areCanonicalJsonStringsEqual(currentValue: string, nextValue: string) {
  const currentCanonical = JSON.stringify(normalizeJsonValueForComparison(parseJsonString(currentValue)));
  const nextCanonical = JSON.stringify(normalizeJsonValueForComparison(parseJsonString(nextValue)));
  return currentCanonical === nextCanonical;
}

const sqlValueComparators: Record<string, SQLValueComparator> = {
  'blocks.content': (currentValue, nextValue) => (
    typeof currentValue === 'string'
    && typeof nextValue === 'string'
    && serializeNoteDocument(currentValue) === serializeNoteDocument(nextValue)
  ),
  'pages.properties': (currentValue, nextValue) => (
    typeof currentValue === 'string'
    && typeof nextValue === 'string'
    && areCanonicalJsonStringsEqual(currentValue, nextValue)
  ),
};

// Any new field-level skip-write equality used by debouncedUpdate/flushUpdate
// should be added as a table.field entry in sqlValueComparators above.
function areSQLValuesEqual(table: string, field: string, currentValue: SQLValue, nextValue: SQLValue) {
  if (currentValue === nextValue) {
    return true;
  }

  const comparator = sqlValueComparators[`${table}.${field}`];
  if (comparator) {
    return comparator(currentValue, nextValue);
  }

  return false;
}

function getPendingUpdateEntries(id: string, table?: string) {
  const entries: Array<[string, PendingUpdate]> = [];

  pendingUpdates.forEach((pending, key) => {
    if (pending.id !== id) return;
    if (table && pending.table !== table) return;
    entries.push([key, pending]);
  });

  return entries;
}

function normalizeDebouncedUpdateOptions(optionsOrDebounceMs?: DebouncedUpdateOptions | number) {
  if (typeof optionsOrDebounceMs === 'number') {
    return {
      debounceMs: optionsOrDebounceMs,
    };
  }

  return {
    afterFlush: optionsOrDebounceMs?.afterFlush,
    debounceMs: optionsOrDebounceMs?.debounceMs ?? DEBOUNCE_MS,
  };
}

export function debouncedUpdate(
  id: string,
  field: string,
  value: SQLValue,
  table = 'tasks',
  optionsOrDebounceMs: DebouncedUpdateOptions | number = DEBOUNCE_MS
) {
  queueUpdate(id, table, optionsOrDebounceMs).fields[field] = value;
}

/** Until then an update is written at once. */
let hurryUntil = 0;

/**
 * Writes what waits, and for a moment anything that joins late: a note's title is looked
 * up before it is queued, so it isn't there yet when the app is told to stop.
 */
export function flushForPause(): Promise<void> {
  hurryUntil = Date.now() + 1500;
  return flushAllUpdates();
}

function queueUpdate(id: string, table: string, optionsOrDebounceMs: DebouncedUpdateOptions | number): PendingUpdate {
  const { afterFlush, debounceMs: wait } = normalizeDebouncedUpdateOptions(optionsOrDebounceMs);
  const debounceMs = Date.now() < hurryUntil ? 0 : wait;
  const pendingKey = getPendingUpdateKey(table, id);
  const timer = setTimeout(() => flushUpdate(id, table), debounceMs);
  const existing = pendingUpdates.get(pendingKey);

  if (existing) {
    existing.debounceMs = debounceMs;
    existing.afterFlush = afterFlush ?? existing.afterFlush;
    clearTimeout(existing.timer);
    existing.timer = timer;
    return existing;
  }
  const pending: PendingUpdate = { id, table, fields: {}, jsonEdits: {}, debounceMs, afterFlush, timer };
  pendingUpdates.set(pendingKey, pending);
  return pending;
}

/**
 * Change one key inside a JSON column, leaving its others alone. Edits to
 * different keys collect, and are put into the row as it stands when they are
 * saved, so neither a quick second edit nor one from another device is lost.
 */
export function debouncedJsonEdit(
  id: string,
  field: string,
  path: string[],
  value: JsonValue | undefined,
  table: string,
  optionsOrDebounceMs: DebouncedUpdateOptions | number = DEBOUNCE_MS
) {
  const { jsonEdits } = queueUpdate(id, table, optionsOrDebounceMs);
  (jsonEdits[field] ??= new Map()).set(JSON.stringify(path), { path, value });
}

/** An edit still waiting to be saved, for a caller that builds on the current value. */
export function pendingJsonEdit(id: string, field: string, path: string[], table: string): { value: JsonValue | undefined } | undefined {
  return pendingUpdates.get(getPendingUpdateKey(table, id))?.jsonEdits[field]?.get(JSON.stringify(path));
}

function withJsonEdit(source: unknown, [key, ...rest]: string[], value: JsonValue | undefined): Record<string, unknown> {
  // Nested objects are sometimes stored as a JSON string of their own.
  const parsed = typeof source === 'string' ? parseJsonString(source) : source;
  const next: Record<string, unknown> = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { ...parsed } : {};
  // An undefined value goes when this is made into JSON, which is the removal.
  next[key] = rest.length > 0 ? withJsonEdit(next[key], rest, value) : value;
  return next;
}

export function cancelUpdate(id: string, field: string, table?: string) {
  const entries = getPendingUpdateEntries(id, table);

  entries.forEach(([pendingKey, pending]) => {
    if (!(field in pending.fields) && !(field in pending.jsonEdits)) return;

    delete pending.fields[field];
    delete pending.jsonEdits[field];
    if (Object.keys(pending.fields).length > 0 || Object.keys(pending.jsonEdits).length > 0) return;

    clearTimeout(pending.timer);
    pendingUpdates.delete(pendingKey);
  });
}

export async function flushUpdate(id: string, table?: string): Promise<void> {
  const entries = getPendingUpdateEntries(id, table);
  if (entries.length === 0) return;

  await Promise.all(entries.map(async ([pendingKey, pending]) => {
    clearTimeout(pending.timer);
    pendingUpdates.delete(pendingKey);

    const { table, fields, jsonEdits } = pending;
    const touch = TABLES_WITH_UPDATED_AT.has(table) ? [`updated_at = ${SQL_UTC_NOW_EXPRESSION}`] : [];
    let wrote = false;

    // `finally`: when saving the fields fails, the JSON edits still have to be saved.
    try {
      const keys = Object.keys(fields);
      const row = keys.length > 0
        ? await db.getOptional<Record<string, SQLValue>>(`SELECT ${keys.join(', ')} FROM ${table} WHERE id = ? LIMIT 1`, [pending.id])
        : null;
      const changed = row ? keys.filter((field) => !areSQLValuesEqual(table, field, row[field], fields[field])) : keys;
      if (changed.length > 0) {
        await db.execute(
          `UPDATE ${table} SET ${[...changed.map((field) => `${field} = ?`), ...touch].join(', ')} WHERE id = ?`,
          [...changed.map((field) => fields[field]), pending.id]
        );
        wrote = true;
      }
    } finally {
      const keys = Object.keys(jsonEdits);
      // In a transaction: nothing can change the row between reading it and writing it back.
      if (keys.length > 0) await db.writeTransaction(async (tx) => {
        const row = await tx.getOptional<Record<string, SQLValue>>(`SELECT ${keys.join(', ')} FROM ${table} WHERE id = ? LIMIT 1`, [pending.id]);
        if (!row) return;

        const changed = keys.flatMap((field) => {
          let next: unknown = row[field];
          for (const { path, value } of jsonEdits[field].values()) next = withJsonEdit(next, path, value);
          const serialized = JSON.stringify(next);
          return areCanonicalJsonStringsEqual(String(row[field] ?? '{}'), serialized) ? [] : [{ field, serialized }];
        });
        if (changed.length === 0) return;

        await tx.execute(
          `UPDATE ${table} SET ${[...changed.map(({ field }) => `${field} = ?`), ...touch].join(', ')} WHERE id = ?`,
          [...changed.map(({ serialized }) => serialized), pending.id]
        );
        wrote = true;
      });
    }
    if (wrote) await pending.afterFlush?.();
  }));
}

interface PendingExecute {
  id?: string;
  sql: string;
  params: SQLValue[];
  afterFlush?: AfterFlushCallback;
}

const pendingExecutes: PendingExecute[] = [];
let executeTimer: ReturnType<typeof setTimeout> | null = null;

export function debouncedExecute(
  sql: string,
  params: SQLValue[],
  entityId?: string,
  debounceMs = DEBOUNCE_MS,
  afterFlush?: AfterFlushCallback
) {
  if (entityId) {
    const existing = pendingExecutes.find((execute) => execute.id === entityId);
    if (existing) {
      existing.sql = sql;
      existing.params = params;
      existing.afterFlush = afterFlush ?? existing.afterFlush;
    } else {
      pendingExecutes.push({ id: entityId, sql, params, afterFlush });
    }
  } else {
    pendingExecutes.push({ id: entityId, sql, params, afterFlush });
  }

  if (executeTimer) clearTimeout(executeTimer);
  executeTimer = setTimeout(flushExecutes, debounceMs);
}

export function cancelExecute(entityId: string) {
  for (let index = pendingExecutes.length - 1; index >= 0; index--) {
    if (pendingExecutes[index].id === entityId) {
      pendingExecutes.splice(index, 1);
    }
  }

  if (pendingExecutes.length === 0 && executeTimer) {
    clearTimeout(executeTimer);
    executeTimer = null;
  }
}

export async function flushExecutes() {
  if (executeTimer) { clearTimeout(executeTimer); executeTimer = null; }
  while (pendingExecutes.length > 0) {
    const pending = pendingExecutes[0];
    await db.execute(pending.sql, pending.params);
    pendingExecutes.shift();
    await pending.afterFlush?.();
  }
}

export function hasPendingWrites(): boolean {
  return pendingUpdates.size > 0 || pendingExecutes.length > 0;
}

export async function flushAllUpdates() {
  await flushExecutes();

  const updatePromises: Promise<void>[] = [];
  const pendingIds = new Set(Array.from(pendingUpdates.values(), (pending) => pending.id));
  for (const id of pendingIds) {
    updatePromises.push(flushUpdate(id));
  }

  await Promise.all(updatePromises.filter(Boolean));
}