/// <reference types="vitest/globals" />

/** A finished scheduled task becoming a log entry, on a real SQLite. */
import { openTestDatabase, type TestDatabase } from "../tags/sqlite.helpers";

const h = vi.hoisted(() => ({ db: null as unknown as Record<string, unknown> }));
vi.mock("@/lib/powersync/db", () => ({ db: new Proxy({}, { get: (_t, key: string) => h.db[key] }) }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "11111111-1111-4111-8111-111111111111" }));

import { EVENT_BLOCK_TYPE, EVENTS_KEY, OCCURRENCE_BLOCK_TYPE } from "@/lib/events/events";
import { materializeDueEvents } from "@/lib/events/materialize";
import { systemPageId } from "@/lib/notes/system-pages";

let db: TestDatabase;
beforeEach(() => {
  db = openTestDatabase();
  h.db = db;
});

it.each([
  ["when it was completed, not when it was last edited", "2026-05-02T08:00:00.000Z", "2026-05-02T08:00:00.000Z"],
  ["its last edit, for a task finished before completion times were kept", null, "2026-05-09T21:00:00.000Z"],
])("logs %s", async (_name, completed_at, at) => {
  const page = systemPageId("11111111-1111-4111-8111-111111111111", "event", EVENTS_KEY);
  db.insert("blocks", { id: "e1", page_id: page, type: EVENT_BLOCK_TYPE, content: JSON.stringify({ title: "Water the plants", lastTaskId: "t1", lastMaterializedKey: "2026-05-02" }) });
  db.insert("tasks", { id: "t1", state: "completed", completed_at, updated_at: "2026-05-09T21:00:00.000Z" });

  await materializeDueEvents();

  const logs = db.all<{ content: string }>("SELECT content FROM blocks WHERE type = ?", [OCCURRENCE_BLOCK_TYPE]);
  expect(logs.map((log) => (JSON.parse(log.content) as { at: string }).at)).toEqual([at]);
});
