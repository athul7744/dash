import { AppSchema } from "@/lib/powersync/AppSchema";

type Param = string | number | null;

/** The part of Node's own SQLite used here; the installed Node types predate it. */
interface Sqlite {
  exec(sql: string): void;
  prepare(sql: string): { run(...params: Param[]): unknown; all(...params: Param[]): unknown[] };
}

/**
 * An in-memory SQLite with the app's own tables, behind the few methods the app
 * calls on PowerSync's database. For code whose point is its SQL: a hand-written
 * stand-in would only prove that the test agrees with itself.
 *
 * `queue` adds PowerSync's upload queue, `ps_crud`, filled by triggers in the same
 * shape: a put holds the columns that have a value, a patch those that changed.
 */
export function openTestDatabase({ queue = false }: { queue?: boolean } = {}) {
  // Read through `process` so Vite doesn't try to resolve a builtin it doesn't list.
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite" as "node:fs") as unknown as { DatabaseSync: new (path: string) => Sqlite };
  const sqlite = new DatabaseSync(":memory:");
  for (const table of AppSchema.tables) {
    sqlite.exec(`CREATE TABLE "${table.name}" (id TEXT PRIMARY KEY, ${table.columns.map((c) => `"${c.name}" ${c.type}`).join(", ")})`);
  }

  if (queue) {
    sqlite.exec("CREATE TABLE ps_crud (id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT, tx_id INTEGER)");
    for (const { name, columns, localOnly } of AppSchema.tables) {
      if (localOnly) continue;
      const record = (event: string, op: string, row: string, when: (column: string) => string) => {
        const values = columns.map((c) => `SELECT '${c.name}' AS k, ${row}."${c.name}" AS v WHERE ${when(c.name)}`).join(" UNION ALL ");
        const data = op === "DELETE" ? "" : `, 'data', json((SELECT json_group_object(k, v) FROM (${values})))`;
        sqlite.exec(`CREATE TRIGGER "${name}_${op}" AFTER ${event} ON "${name}" BEGIN INSERT INTO ps_crud (data) VALUES (json_object('op', '${op}', 'type', '${name}', 'id', ${row}.id${data})); END`);
      };
      record("INSERT", "PUT", "NEW", (column) => `NEW."${column}" IS NOT NULL`);
      record("UPDATE", "PATCH", "NEW", (column) => `NEW."${column}" IS NOT OLD."${column}"`);
      record("DELETE", "DELETE", "OLD", () => "1");
    }
  }

  let lastWrite: Promise<unknown> = Promise.resolve();
  const ctx = {
    async execute(sql: string, params: unknown[] = []): Promise<unknown> {
      return sqlite.prepare(sql).run(...(params as Param[]));
    },
    async getAll<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      return sqlite.prepare(sql).all(...(params as Param[])) as T[];
    },
    async getOptional<T>(sql: string, params: unknown[] = []): Promise<T | null> {
      return (sqlite.prepare(sql).all(...(params as Param[])) as T[])[0] ?? null;
    },
  };

  return {
    ...ctx,
    /** The same read without the wait, for a stubbed query hook. */
    getAllSync<T>(sql: string, params: unknown[] = []): T[] {
      return sqlite.prepare(sql).all(...(params as Param[])) as T[];
    },
    /** The same read without the promise, for a stand-in of `useQuery`. */
    all<T>(sql: string, params: readonly unknown[] = []): T[] {
      return sqlite.prepare(sql).all(...(params as Param[])) as T[];
    },
    /** One at a time, as PowerSync runs them. */
    writeLock: <T>(run: (tx: typeof ctx) => Promise<T>): Promise<T> => run(ctx),
    async writeTransaction<T>(run: (tx: typeof ctx) => Promise<T>): Promise<T> {
      const before = lastWrite;
      let done = () => {};
      lastWrite = new Promise<void>((resolve) => (done = resolve));
      await before;
      sqlite.exec("BEGIN");
      try {
        const result = await run(ctx);
        sqlite.exec("COMMIT");
        return result;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      } finally {
        done();
      }
    },
    insert(table: string, row: Record<string, Param>) {
      const names = Object.keys(row);
      sqlite.prepare(`INSERT INTO "${table}" (${names.map((n) => `"${n}"`).join(",")}) VALUES (${names.map(() => "?").join(",")})`).run(...Object.values(row));
    },
  };
}

export type TestDatabase = ReturnType<typeof openTestDatabase>;
