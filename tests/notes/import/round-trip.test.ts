/// <reference types="vitest/globals" />

/** A vault in and out again, over real SQL: links, the journal, stopping, importing twice, undo. */

import { openTestDatabase, type TestDatabase } from "../../tags/sqlite.helpers";

const store = vi.hoisted(() => ({ db: null as unknown as Record<string, unknown> }));
vi.mock("@/lib/powersync/db", () => ({
  get db() {
    return store.db;
  },
}));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: () => Promise.resolve("user-1") }));
vi.mock("@/lib/storage/attachments", () => ({ storeFileBytes: vi.fn(), insertAttachmentRow: vi.fn(), discardStoredBytes: vi.fn(), deleteEntityAttachments: vi.fn() }));

import { runMarkdownImport, type ExistingPage, type ImportMapping } from "@/lib/notes/import/run-import";
import { scanVaultFiles } from "@/lib/notes/import/scan-import";
import { LAST_IMPORT_BATCH_QUERY, undoImportBatch } from "@/lib/notes/import/undo-import";
import { systemPageId } from "@/lib/notes/system-pages";

const PLAIN: ImportMapping = { properties: new Map(), definitionIds: new Map(), tags: new Map(), tagIds: new Map(), tagFolders: false, downloadRemoteImages: false };
const DAY = systemPageId("user-1", "journal", "2026-12-30");
let db: TestDatabase;

const vaultFile = (path: string, text: string) => {
  const file = new File([text], path.split("/").pop()!, { lastModified: Date.UTC(2022, 11, 27) });
  Object.defineProperty(file, "webkitRelativePath", { value: `Vault/${path}` });
  return file;
};
async function importVault(vault: Record<string, string>, options: { signal?: AbortSignal; onProgress?: () => void } = {}) {
  const pages = db.all<ExistingPage>("SELECT id, CASE WHEN deleted_at IS NULL AND json_extract(properties, '$.kind') IS NULL THEN title ELSE '' END AS title FROM pages");
  const scan = await scanVaultFiles(Object.entries(vault).map(([path, text]) => vaultFile(path, text)), { alreadyImported: new Set() });
  return runMarkdownImport(scan.files, scan, PLAIN, { existingPages: pages, ...options });
}
const idOf = (title: string) => db.all<{ id: string }>("SELECT id FROM pages WHERE title = ? AND deleted_at IS NULL", [title])[0]?.id;
const contentOf = (pageId: string) => db.all<{ content: string }>("SELECT content FROM blocks WHERE page_id = ? ORDER BY sort_rank", [pageId]).map((row) => row.content);
const linksFrom = (pageId: string) => db.all<{ target_id: string }>("SELECT e.target_id FROM edges e JOIN blocks b ON b.id = e.source_block_id WHERE b.page_id = ?", [pageId]).map((row) => row.target_id);

beforeEach(() => {
  db = openTestDatabase();
  store.db = db;
});

it("links to a note that comes later, or gets another name", async () => {
  db.insert("pages", { id: "mine", title: "Zoo", properties: "{}" });
  await importVault({ "pages/A.md": "- see [[Zoo]]", "pages/Zoo.md": "- animals" });
  expect(idOf("Zoo (2)")).toBeTruthy();
  expect(linksFrom(idOf("A"))).toEqual([idOf("Zoo (2)")]);
});

it("keeps the age of a note's file", async () => {
  await importVault({ "pages/A.md": "- a" });
  expect(db.all<{ created_at: string }>("SELECT created_at FROM pages")[0].created_at).toBe("2022-12-27T00:00:00.000Z");
});

it("adds a journal file under what the day already says, and takes only that out again", async () => {
  db.insert("pages", { id: DAY, title: "Journal", properties: JSON.stringify({ kind: "journal", key: "2026-12-30" }) });
  db.insert("blocks", { id: "own", page_id: DAY, type: "paragraph", content: '"mine"', sort_rank: "0|i00000:", updated_at: "2026-12-30T08:00:00.000Z" });

  const result = await importVault({ "journals/2026_12_30.md": "- one\n- two", "pages/A.md": "- a" });
  expect(result).toMatchObject({ days: 1, pageIds: [idOf("A")], failures: [] });
  const contents = contentOf(DAY);
  expect(contents).toHaveLength(3);
  expect(contents[0]).toBe('"mine"');
  expect(contents[2]).toContain("two");
  expect(new Set(db.all<{ sort_rank: string }>("SELECT sort_rank FROM blocks WHERE page_id = ?", [DAY]).map((row) => row.sort_rank)).size).toBe(3);

  expect(await undoImportBatch(result.batchId)).toEqual({ notes: 1, days: 1 });
  expect(contentOf(DAY)).toEqual(['"mine"']);
  expect(JSON.parse(db.all<{ properties: string }>("SELECT properties FROM pages WHERE id = ?", [DAY])[0].properties)).toEqual({ kind: "journal", key: "2026-12-30" });
  expect(idOf("A")).toBeUndefined();
  expect(db.all(LAST_IMPORT_BATCH_QUERY)).toEqual([]);
});

it("removes a day it made, unless a line there was changed since", async () => {
  const first = await importVault({ "journals/2026_12_30.md": "- one" });
  await undoImportBatch(first.batchId);
  expect(db.all("SELECT id FROM pages")).toEqual([]);

  const second = await importVault({ "journals/2026_12_30.md": "- one\n- two" });
  await db.execute("UPDATE blocks SET updated_at = '2999-01-01T00:00:00.000Z' WHERE content LIKE '%two%'");
  await undoImportBatch(second.batchId);
  expect(contentOf(DAY)).toHaveLength(1);
});

it("puts two files for one day together, and undoes both", async () => {
  const result = await importVault({ "journals/2026_12_30.md": "- one", "journals/2026-12-30.md": "- two" });
  expect(result.days).toBe(1);
  expect(contentOf(DAY)).toHaveLength(2);
  await undoImportBatch(result.batchId);
  expect(db.all("SELECT id FROM blocks")).toEqual([]);
});

it("turns links back into text for notes a stop left out", async () => {
  const vault = { "pages/A.md": "- see [[B]]", "pages/B.md": "- b" };
  const stopper = new AbortController();
  const result = await importVault(vault, { signal: stopper.signal, onProgress: () => stopper.abort() });

  expect(result).toMatchObject({ left: 1, pageIds: [idOf("A")] });
  expect(contentOf(idOf("A"))[0]).toContain("[[B]]");
  expect(linksFrom(idOf("A"))).toEqual([]);
});

it("gives a note the same id each time, so a cut-off import can be finished, and a copy its own", async () => {
  await importVault({ "pages/A.md": "- a" });
  const first = idOf("A");
  await importVault({ "pages/A.md": "- a" });
  expect(idOf("A (2)")).not.toBe(first);

  db = openTestDatabase();
  store.db = db;
  await importVault({ "pages/A.md": "- a" });
  expect(idOf("A")).toBe(first);
});

it("comes in under the same names after an undo", async () => {
  await undoImportBatch((await importVault({ "pages/A.md": "- a" })).batchId);
  await importVault({ "pages/A.md": "- a" });
  expect(idOf("A")).toBeTruthy();
});
