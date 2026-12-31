/// <reference types="vitest/globals" />

/** The bookmark for an address given in a note, on real SQLite. */
import { openTestDatabase, type TestDatabase } from "../tags/sqlite.helpers";

const h = vi.hoisted(() => ({ db: null as unknown as Record<string, unknown>, metadata: vi.fn() }));
vi.mock("@/lib/powersync/db", () => ({ get db() { return h.db; } }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "u1" }));
vi.mock("@/lib/web-fetch/client", () => ({ fetchPageMetadata: h.metadata, fetchPageHtml: async () => null }));
vi.mock("@/lib/storage/remote-image", () => ({ fetchPreviewImage: async () => null }));

import { parseBookmarkContent } from "@/lib/bookmarks/bookmarks";
import { bookmarkForNote } from "@/lib/bookmarks/fetch-metadata";

let sqlite: TestDatabase;
const bookmarks = () => sqlite.all<{ id: string; content: string }>("SELECT * FROM blocks WHERE type = 'bookmark'").map((row) => ({ id: row.id, ...parseBookmarkContent(row.content) }));

beforeEach(() => {
  sqlite = openTestDatabase();
  h.db = { ...sqlite, onChangeWithCallback: () => {} };
  h.metadata.mockReset().mockResolvedValue({ title: "Better knots" });
});

it("makes one that counts as read, with the page's title", async () => {
  const made = await bookmarkForNote("knots.example/a");
  expect(made).toMatchObject({ title: "Better knots", url: "https://knots.example/a" });
  expect(bookmarks()).toMatchObject([{ id: made.id, title: "Better knots", unread: false }]);
});

it("takes the one that is there already", async () => {
  const first = await bookmarkForNote("https://knots.example/a/");
  expect((await bookmarkForNote("https://knots.example/a")).id).toBe(first.id);
  expect(bookmarks()).toHaveLength(1);
});

it("still makes one when the page doesn't answer", async () => {
  h.metadata.mockResolvedValue(null);
  expect((await bookmarkForNote("https://knots.example/a")).title).toBe("knots.example");
});

it("keeps a link card's title and picture", async () => {
  sqlite.insert("attachments", { id: "a1", block_id: "card", file_path: "u1/a1" });
  const made = await bookmarkForNote("https://knots.example/a", { title: "My knots", image: "a1" });
  expect(made.title).toBe("My knots");
  expect(sqlite.all("SELECT id FROM attachments WHERE block_id = ?", [made.id])).toHaveLength(1);
  expect(bookmarks()[0].title).toBe("My knots");
});
