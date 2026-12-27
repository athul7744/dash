/// <reference types="vitest/globals" />

vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: () => Promise.resolve("u") }));
const { execute } = vi.hoisted(() => ({ execute: vi.fn(async () => undefined) }));
vi.mock("@/lib/powersync/db", () => ({ db: { execute } }));

import { createTag } from "@/lib/tasks/tags";

it("has written the tag by the time it returns its id", async () => {
  // The caller links something to the tag next, and that row must not be queued
  // for upload ahead of the tag it points at.
  const id = await createTag("work", "sky");
  expect(execute).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO tags"), [id, "u", "work", "sky"]);
});
