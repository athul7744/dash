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
 */
export function openTestDatabase() {
  // Read through `process` so Vite doesn't try to resolve a builtin it doesn't list.
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite" as "node:fs") as unknown as { DatabaseSync: new (path: string) => Sqlite };
  const sqlite = new DatabaseSync(":memory:");
  for (const table of AppSchema.tables) {
    sqlite.exec(`CREATE TABLE "${table.name}" (id TEXT PRIMARY KEY, ${table.columns.map((c) => `"${c.name}" ${c.type}`).join(", ")})`);
  }

  const ctx = {
    async execute(sql: string, params: unknown[] = []): Promise<unknown> {
      return sqlite.prepare(sql).run(...(params as Param[]));
    },
    async getAll<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      return sqlite.prepare(sql).all(...(params as Param[])) as T[];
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
    async getOptional<T>(sql: string, params: unknown[] = []): Promise<T | null> {
      return (await ctx.getAll<T>(sql, params))[0] ?? null;
    },
    async writeTransaction<T>(run: (tx: typeof ctx) => Promise<T>): Promise<T> {
      sqlite.exec("BEGIN");
      try {
        const result = await run(ctx);
        sqlite.exec("COMMIT");
        return result;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
    insert(table: string, row: Record<string, Param>) {
      const names = Object.keys(row);
      sqlite.prepare(`INSERT INTO "${table}" (${names.map((n) => `"${n}"`).join(",")}) VALUES (${names.map(() => "?").join(",")})`).run(...Object.values(row));
    },
  };
}

export type TestDatabase = ReturnType<typeof openTestDatabase>;
