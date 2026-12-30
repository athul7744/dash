import { afterEach, beforeEach, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ forgot: [] as string[], erased: 0, works: true }));
vi.mock("@/lib/powersync/db", async () => (await import("./locked.helpers")).dbModule);
vi.mock("@/lib/storage/local-blob-store", async () => (await import("./locked.helpers")).blobStoreModule);
vi.mock("@/lib/shared/logger", async () => (await import("./locked.helpers")).loggerModule);
vi.mock("@/lib/search/search-index", () => ({ forgetNoteText: async (id: string) => void calls.forgot.push(id) }));
vi.mock("@/lib/powersync/erase", () => ({ overwriteDeleted: async () => {}, eraseDeleted: async () => { calls.erased++; return calls.works; } }));

import { preloadQuery, rememberedQueryCount } from "@/hooks/use-cached-query";
import { clearLockedCopies } from "@/lib/notes/locked/clear-copies";

import { aBlock, addBlock, addFile, addPage, device, files, PAGE, useNewDevice, words } from "./locked.helpers";

const item = (id: string) => device.db.insert("encrypted_items", { id, item_type: "note", item_id: PAGE, key_id: "k", version: 1, data: "x" });
const downloaded = (type: string, id: string, data: unknown) => device.db.execute("INSERT INTO ps_oplog (row_type, row_id, data) VALUES (?, ?, ?)", [type, id, JSON.stringify(data)]);

beforeEach(async () => {
  useNewDevice();
  Object.assign(calls, { forgot: [], erased: 0, works: true });
  await device.db.execute("CREATE TABLE ps_oplog (row_type TEXT, row_id TEXT, data TEXT)");
  addPage(device.db, { encrypted: true });
});
afterEach(() => vi.clearAllMocks());

it("clears a note another device locked, once", async () => {
  item("i1");
  expect(await clearLockedCopies()).toBe(true);
  item("i2");
  expect(await clearLockedCopies()).toBe(true);
  expect(calls).toMatchObject({ forgot: [PAGE], erased: 1 });
});

it("forgets the lists read before another device locked a note", async () => {
  await preloadQuery("SELECT preview", [], async () => [{ preview_content: "marmalade" }]);
  await clearLockedCopies();
  expect(rememberedQueryCount()).toBe(1);
  item("i1");
  await clearLockedCopies();
  expect(rememberedQueryCount()).toBe(0);
});

it("removes files whose rows are gone, and keeps those in use or refused by the server", async () => {
  addFile(device.db, "used", { page_id: PAGE }, "a.png", "a");
  for (const id of ["old", "refused"]) files.set(id, new Blob([id]));
  device.db.insert("rejected_uploads", { id: "r1", table_name: "attachments", row_id: "refused" });
  await clearLockedCopies();
  expect([...files.keys()]).toEqual(["used", "old", "refused"]);
  item("i1");
  await clearLockedCopies();
  expect([...files.keys()]).toEqual(["used", "refused"]);
});

it("waits while its plain rows, or the downloaded copies of them, are still here", async () => {
  item("i1");
  addBlock(device.db, aBlock("b1", words("marmalade")));
  await downloaded("blocks", "b1", { page_id: PAGE, content: "marmalade" });
  await downloaded("pages", PAGE, { properties: '{"summary":"marmalade"}' });
  expect(await clearLockedCopies()).toBe(false);
  await device.db.execute("DELETE FROM blocks");
  expect(await clearLockedCopies()).toBe(false);
  await device.db.execute("DELETE FROM ps_oplog WHERE row_type = 'blocks'");
  expect(await clearLockedCopies()).toBe(false);
  expect(calls.erased).toBe(0);
  await device.db.execute(`UPDATE ps_oplog SET data = '{"properties":"{\\"encrypted\\":true}"}'`);
  expect(await clearLockedCopies()).toBe(true);
  expect(calls.erased).toBe(1);
});

it("tries again after a failure, and starts over when a lock came off and went back on", async () => {
  item("i1");
  calls.works = false;
  expect(await clearLockedCopies()).toBe(false);
  calls.works = true;
  expect(await clearLockedCopies()).toBe(true);
  await device.db.execute("DELETE FROM encrypted_items");
  expect(await clearLockedCopies()).toBe(true);
  item("i2");
  expect(await clearLockedCopies()).toBe(true);
  expect(calls.erased).toBe(3);
});
