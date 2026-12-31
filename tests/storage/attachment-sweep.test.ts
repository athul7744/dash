import { beforeEach, describe, expect, it, vi } from "vitest";

/** The sweep compares the files on the server with the rows. It must never delete a file that has a row somewhere. */

const DAY = 24 * 60 * 60_000;
const PAGE = 1000;
type Row = { id: string; file_path: string; sync_state: string };

const h = vi.hoisted(() => ({
  local: [] as { id: string; file_path: string; sync_state: string }[],
  /** Paths the server has a row for. */
  server: [] as string[],
  files: {} as Record<string, number>,
  held: new Set<string>(),
  removed: [] as string[],
  uploaded: [] as string[],
  failing: null as null | "list" | "rows",
}));

vi.mock("@/lib/powersync/db", () => ({
  db: {
    waitForFirstSync: async () => {},
    onChangeWithCallback: vi.fn(),
    getAll: async (sql: string) => (sql.includes("sync_state = 'pending'") ? h.local.filter((row) => row.sync_state === "pending") : [...h.local]),
    execute: async (sql: string, [id]: string[]) => {
      h.local = h.local.map((row) => (row.id === id ? { ...row, sync_state: sql.includes("'pending'") ? "pending" : "synced" } : row));
    },
  },
}));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "u" }));
vi.mock("@/lib/shared/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/storage/local-blob-store", () => ({
  persistStorage: async () => {},
  has: async (id: string) => h.held.has(id),
  get: async (id: string) => (h.held.has(id) ? new Blob(["x"]) : null),
}));
vi.mock("@/lib/storage/attachments", () => ({
  bucket: () => ({
    listV2: async ({ prefix, cursor }: { prefix: string; cursor?: string }) => {
      const from = Number(cursor ?? 0);
      // The connection drops after the first page, so what came before is not the whole list.
      if (h.failing === "list" && from > 0) return { data: null, error: new Error("offline") };
      const names = Object.keys(h.files).filter((path) => path.startsWith(prefix));
      const hasNext = from + PAGE < names.length || h.failing === "list";
      const objects = names.slice(from, from + PAGE).map((name) => ({ name, created_at: new Date(h.files[name]).toISOString() }));
      return { data: { folders: [], objects, hasNext, nextCursor: hasNext ? String(from + PAGE) : undefined }, error: null };
    },
    remove: async (paths: string[]) => { h.removed.push(...paths); return { error: null }; },
    upload: async (path: string) => { h.uploaded.push(path); return { error: null }; },
  }),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({
        in: async (_column: string, paths: string[]) =>
          h.failing === "rows" ? { data: null, error: new Error("offline") } : { data: h.server.filter((path) => paths.includes(path)).map((file_path) => ({ file_path })), error: null },
      }),
    }),
  }),
}));

const row = (id: string, sync_state = "synced"): Row => ({ id, file_path: `u/${id}/${id}.jpg`, sync_state });
const old = Date.now() - 2 * DAY;

/** A fresh copy of the module each time: it remembers when it last swept. */
async function sweep() {
  vi.resetModules();
  const { syncAttachmentsAfterSync } = await import("@/lib/storage/attachment-sync");
  await syncAttachmentsAfterSync();
  await new Promise((done) => setTimeout(done, 30));
}

beforeEach(() => {
  Object.assign(h, { local: [], server: [], files: {}, held: new Set(), removed: [], uploaded: [], failing: null });
  vi.stubGlobal("window", { addEventListener: vi.fn() });
  vi.stubGlobal("navigator", { onLine: true });
});

describe("the file sweep", () => {
  it("removes an old file that has no row anywhere", async () => {
    h.local = [row("a")];
    h.server = ["u/a/a.jpg"];
    h.files = { "u/a/a.jpg": old, "u/gone/gone.jpg": old };
    await sweep();
    expect(h.removed).toEqual(["u/gone/gone.jpg"]);
  });

  it("keeps a file whose row this device hasn't received yet", async () => {
    h.server = ["u/a/a.jpg"];
    h.files = { "u/a/a.jpg": old, "u/gone/gone.jpg": old };
    await sweep();
    expect(h.removed).toEqual(["u/gone/gone.jpg"]);
  });

  it("keeps a new file, whose row may still be on its way to the server", async () => {
    h.files = { "u/a/a.jpg": Date.now() - 60_000, "u/gone/gone.jpg": old };
    await sweep();
    expect(h.removed).toEqual(["u/gone/gone.jpg"]);
  });

  it.each(["list", "rows"] as const)("changes nothing when it can't read the server's %s", async (failing) => {
    h.failing = failing;
    h.local = [row("a")];
    h.held = new Set(["a"]);
    h.files = { "u/a/a.jpg": old, "u/gone/gone.jpg": old };
    await sweep();
    expect([h.removed, h.uploaded]).toEqual([[], []]);
  });

  it("sees past the first thousand files", async () => {
    h.local = Array.from({ length: 1200 }, (_, i) => row(`p${i}`));
    h.held = new Set(h.local.map(({ id }) => id));
    h.files = { ...Object.fromEntries(h.local.map(({ file_path }) => [file_path, old])), "u/gone/gone.jpg": old };
    await sweep();
    expect([h.removed, h.local.filter((r) => r.sync_state !== "synced")]).toEqual([["u/gone/gone.jpg"], []]);
  });

  it("marks a file the server lost to go up again, if it is held here", async () => {
    h.local = [row("held"), row("elsewhere")];
    h.server = h.local.map((r) => r.file_path);
    h.held = new Set(["held"]);
    await sweep();
    expect(h.local.map((r) => r.sync_state)).toEqual(["pending", "synced"]);
    await sweep();
    expect(h.uploaded).toEqual(["u/held/held.jpg"]);
  });

  it("doesn't bring back a file another device deleted, or locked", async () => {
    h.local = [row("deleted"), row("lost")];
    h.server = ["u/lost/lost.jpg"];
    h.held = new Set(["deleted", "lost"]);
    await sweep();
    expect(h.local.map((r) => r.sync_state)).toEqual(["synced", "pending"]);
  });
});
