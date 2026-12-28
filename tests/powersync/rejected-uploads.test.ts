/// <reference types="vitest/globals" />

/** Putting a refused change back, on a real SQLite. */
import { dismissRejected, keepRejected, REJECTED_UPLOADS_QUERY, retryRejected, type RejectedUpload } from "@/lib/powersync/rejected-uploads";
import { openTestDatabase, type TestDatabase } from "../tags/sqlite.helpers";

let db: TestDatabase;
beforeEach(() => { db = openTestDatabase(); });

const asDb = () => db as unknown as Parameters<typeof retryRejected>[0];
const listed = () => db.all<RejectedUpload>(REJECTED_UPLOADS_QUERY);
const refuse = async (kind: "put" | "patch" | "delete", data: Record<string, unknown> = {}) => {
  await keepRejected(asDb(), { kind, table: "pages", id: "p1", data }, "duplicate key");
  return listed()[0];
};

describe("refused changes", () => {
  it("brings back a row the download removed, with its JSON as text", async () => {
    await retryRejected(asDb(), await refuse("put", { id: "p1", title: "Ideas", properties: { kind: "note" } }));
    expect(db.all("SELECT id, title, properties FROM pages")).toEqual([{ id: "p1", title: "Ideas", properties: '{"kind":"note"}' }]);
    expect(listed()).toEqual([]);
  });

  it("makes an edit or a delete again, and never remakes a row from an edit alone", async () => {
    await retryRejected(asDb(), await refuse("patch", { id: "p1", title: "New" }));
    expect(db.all("SELECT id FROM pages")).toEqual([]);

    db.insert("pages", { id: "p1", title: "Old" });
    await retryRejected(asDb(), await refuse("patch", { id: "p1", title: "New" }));
    expect(db.all("SELECT title FROM pages")).toEqual([{ title: "New" }]);
    await retryRejected(asDb(), await refuse("delete"));
    expect(db.all("SELECT id FROM pages")).toEqual([]);
  });

  it("forgets one that is discarded, and touches nothing else", async () => {
    db.insert("pages", { id: "p1", title: "Old" });
    await dismissRejected(asDb(), (await refuse("delete")).id);
    expect(listed()).toEqual([]);
    expect(db.all("SELECT id FROM pages")).toEqual([{ id: "p1" }]);
  });
});
