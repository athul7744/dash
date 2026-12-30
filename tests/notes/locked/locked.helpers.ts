import { LexoRank } from "lexorank";

import type { LockedBlock } from "@/lib/notes/locked/content";
import type { db } from "@/lib/powersync/db";
import { openTestDatabase, type TestDatabase } from "../../tags/sqlite.helpers";

/** What the stand-ins below work on. Set anew for each test. */
export const device = { db: null as unknown as TestDatabase };

/** The stored bytes of every file, by id. Two devices share it, as they do Storage. */
export const files = new Map<string, Blob>();
/** Files this device can't get, though they are listed. */
export const elsewhere = new Set<string>();

/** The app's one database, whichever is in use now. */
export const dbModule = {
  db: new Proxy({} as TestDatabase, { get: (_, name) => (name === "onChangeWithCallback" ? () => () => {} : device.db[name as keyof TestDatabase]) }),
};
export const blobStoreModule = {
  put: async (id: string, blob: Blob) => void files.set(id, blob),
  get: async (id: string) => (elsewhere.has(id) ? null : (files.get(id) ?? null)),
  has: async (id: string) => files.has(id) && !elsewhere.has(id),
  remove: async (id: string) => void files.delete(id),
  storedBefore: async () => [...files.keys()],
  persistStorage: async () => {},
};
export const authModule = { getCurrentUserId: async () => "u" };
export const serverTablesModule = { requireServerTable: async () => {} };
export const loggerModule = { logger: { info() {}, warn() {}, error() {} } };

/** For code that is handed its database. */
export const asDatabase = (database: TestDatabase) => database as unknown as typeof db;

export function useNewDevice() {
  files.clear();
  elsewhere.clear();
  device.db = openTestDatabase({ queue: true });
}

export const PAGE = "11111111-1111-4111-8111-111111111111";
export const NOW = "2026-01-02T03:04:05.000Z";

export const rank = (n: number) => {
  let at = LexoRank.middle();
  for (let i = 0; i < n; i++) at = at.genNext();
  return at.format();
};
export const doc = (...content: unknown[]) => JSON.stringify({ type: "doc", content });
export const words = (text: string) => doc({ type: "paragraph", content: [{ type: "text", text }] });
export const picture = (id: string) => doc({ type: "image", attrs: { attachmentId: id } });
export const aBlock = (id: string, content: string, at = 0, parent: string | null = null, type = "text"): LockedBlock => ({ id, parent_block_id: parent, type, content, sort_rank: rank(at) });

export function addPage(db: TestDatabase, properties: Record<string, unknown> = {}, over: Record<string, string | null> = {}) {
  db.insert("pages", { id: PAGE, user_id: "u", title: "Holiday", properties: JSON.stringify(properties), created_at: NOW, updated_at: NOW, ...over });
}
export function addBlock(db: TestDatabase, block: LockedBlock, pageId = PAGE) {
  db.insert("blocks", { ...block, user_id: "u", page_id: pageId, updated_at: NOW });
}
export function addFile(db: TestDatabase, id: string, owner: { page_id: string } | { block_id: string }, name: string, bytes: string, mime = "image/png") {
  db.insert("attachments", { id, user_id: "u", ...owner, file_path: `u/x/${id}.png`, sync_state: "pending", mime_type: mime, file_name: name });
  files.set(id, new Blob([bytes], { type: mime }));
}

export const properties = (db: TestDatabase) => JSON.parse(db.all<{ properties: string }>("SELECT properties FROM pages WHERE id = ?", [PAGE])[0].properties) as Record<string, unknown>;
export const count = (db: TestDatabase, table: string) => db.all<{ n: number }>(`SELECT count(*) AS n FROM "${table}"`)[0].n;
export const itemIds = (db: TestDatabase) => db.all<{ id: string }>("SELECT id FROM encrypted_items WHERE item_id = ? ORDER BY created_at, id", [PAGE]).map((row) => row.id);

/** Every value in every table, those behind the search index too. */
export function everything(db: TestDatabase): string {
  const tables = db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'");
  return tables
    .flatMap(({ name }) => db.all<Record<string, unknown>>(`SELECT * FROM "${name}"`).map((row) => `${name}: ${Object.values(row).map((value) => (value instanceof Uint8Array ? Buffer.from(value).toString("latin1") : String(value))).join(" | ")}`))
    .join("\n");
}

export const allBytes = async () => (await Promise.all([...files.values()].map((blob) => blob.text()))).join("\n");

/** The words of a note, one line per block, those inside another set in. */
export function outline(blocks: readonly LockedBlock[]): string[] {
  const lines: string[] = [];
  const ids = new Set(blocks.map((block) => block.id));
  const visit = (parent: string | null, depth: number) => {
    const inside = blocks.filter((block) => (block.parent_block_id !== null && ids.has(block.parent_block_id) ? block.parent_block_id : null) === parent);
    for (const block of inside.sort((a, b) => LexoRank.parse(a.sort_rank).compareTo(LexoRank.parse(b.sort_rank)))) {
      const text = [...block.content.matchAll(/"text":"([^"]*)"/g)].map((match) => match[1]).join("");
      lines.push("  ".repeat(depth) + text);
      visit(block.id, depth + 1);
    }
  };
  visit(null, 0);
  return lines;
}

const SYNCED = ["encryption_keys", "encrypted_items", "pages", "blocks", "edges", "attachments"];

/** Sends a device's queue to the server, in order. */
export function upload(from: TestDatabase, server: TestDatabase) {
  for (const { data } of from.all<{ data: string }>("SELECT data FROM ps_crud ORDER BY id")) {
    const { op, type, id, data: row = {} } = JSON.parse(data) as { op: string; type: string; id: string; data?: Record<string, string> };
    if (op === "PATCH") for (const [column, value] of Object.entries(row)) server.all(`UPDATE "${type}" SET "${column}" = ? WHERE id = ?`, [value, id]);
    else server.all(`DELETE FROM "${type}" WHERE id = ?`, [id]);
    if (op === "PUT") server.insert(type, { ...row, id });
  }
  from.all("DELETE FROM ps_crud");
}

/** Makes a device's tables the same as the server's. */
export function download(server: TestDatabase, to: TestDatabase) {
  if (count(to, "ps_crud") > 0) throw new Error("PowerSync downloads nothing while changes wait");
  for (const table of SYNCED) {
    to.all(`DELETE FROM "${table}"`);
    for (const row of server.all<Record<string, string>>(`SELECT * FROM "${table}"`)) to.insert(table, row);
  }
  to.all("DELETE FROM ps_crud");
}
