import { afterEach, expect, it, vi } from "vitest";

/** A page frozen for Back can hold the database, and is dropped once another asks for a lock it holds. */

vi.mock("@powersync/web", () => ({ PowerSyncDatabase: class {} }));
vi.mock("@/lib/powersync/AppSchema", () => ({ AppSchema: {} }));
vi.mock("@/lib/powersync/SupabaseConnector", () => ({ SupabaseConnector: class {} }));
vi.mock("@/lib/search/search-index", () => ({}));
vi.mock("@/lib/storage/attachment-sync", () => ({}));
vi.mock("@/lib/notes/locked/clear-copies", () => ({}));

afterEach(() => vi.unstubAllGlobals());

it("holds a lock of its own, and asks for the ones other pages hold without waiting for long", async () => {
  const asked: { name: string; signal?: AbortSignal; kept: boolean }[] = [];
  const request = vi.fn((name: string, ...rest: unknown[]) => {
    const run = rest.at(-1) as () => unknown;
    asked.push({ name, signal: rest.length > 1 ? (rest[0] as LockOptions).signal : undefined, kept: run() instanceof Promise });
    return new Promise(() => {});
  });
  const query = vi.fn(async () => ({ held: [{ name: "dash-page-frozen" }, { name: "tab-close-signal-1" }] }));
  vi.stubGlobal("navigator", { locks: { request, query } });
  await import("@/lib/powersync/db");
  await vi.waitFor(() => expect(asked).toHaveLength(2));

  const [own, other] = asked;
  expect(own.name).toMatch(/^dash-page-[0-9a-f-]{36}$/);
  expect(own).toMatchObject({ signal: undefined, kept: true });
  expect(other).toMatchObject({ name: "dash-page-frozen", kept: false });
  // An open tab never gives its lock up.
  await vi.waitFor(() => expect(other.signal?.aborted).toBe(true));
});
