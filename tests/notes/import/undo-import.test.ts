/// <reference types="vitest/globals" />

/**
 * Undoing an import after the dialog has closed.
 *
 * The undo has to outlive the dialog — you only know whether an import worked
 * after opening a few pages — so it's rebuilt from what's already stored on each
 * page rather than from component state. The undo itself is in `round-trip.test.ts`.
 */

vi.mock("@/lib/powersync/db", () => ({ db: {} }));

import {
  LAST_IMPORT_BATCH_QUERY,
  toImportBatchSummary,
  type LastImportBatchRow,
} from "@/lib/notes/import/undo-import";

describe("LAST_IMPORT_BATCH_QUERY", () => {
  it("groups by batch and takes the newest", () => {
    expect(LAST_IMPORT_BATCH_QUERY).toContain("GROUP BY batch_id");
    expect(LAST_IMPORT_BATCH_QUERY).toContain("ORDER BY imported_at DESC");
  });

  it("ignores pages already in the Trash", () => {
    // An import that's been undone has nothing left to undo, so its batch must
    // drop out of the query entirely rather than showing a stale count.
    expect(LAST_IMPORT_BATCH_QUERY).toContain("deleted_at IS NULL");
  });
});

describe("toImportBatchSummary", () => {
  it("reads a row", () => {
    const row: LastImportBatchRow = { batch_id: "b-1", imported_at: "2026-09-08T10:00:00.000Z", page_count: 54 };
    expect(toImportBatchSummary(row)).toEqual({
      batchId: "b-1",
      importedAt: "2026-09-08T10:00:00.000Z",
      pageCount: 54,
    });
  });

  it("is null when there is no import to undo", () => {
    expect(toImportBatchSummary(undefined)).toBeNull();
    expect(toImportBatchSummary({ batch_id: null, imported_at: null, page_count: 0 })).toBeNull();
  });
});
