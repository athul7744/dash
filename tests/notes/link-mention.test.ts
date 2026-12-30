/// <reference types="vitest/globals" />

/** Linking a mention from the note it names, and taking that back. */

import { serializeNoteDocument } from "@/lib/notes/notes-content";

const mocks = vi.hoisted(() => ({ content: "", execute: vi.fn() }));

vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "u1" }));
vi.mock("@/lib/powersync/db", () => {
  const getAll = async (sql: string) => (/FROM blocks WHERE id/.test(sql) ? [{ page_id: "p2", content: mocks.content }] : []);
  const execute = async (sql: string, params: unknown[]) => {
    mocks.execute(sql.replace(/\s+/g, " ").trim().split(" ").slice(0, 3).join(" "), params);
    if (sql.startsWith("UPDATE blocks")) mocks.content = String(params[0]);
  };
  const tx = { getAll, execute, getOptional: async () => null };
  return { db: { ...tx, writeTransaction: (run: (t: typeof tx) => unknown) => run(tx) } };
});

import { linkNoteMention, unlinkNoteMention } from "@/lib/notes/notes";

const line = (text: string) => serializeNoteDocument({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const PAGE = { id: "7d0f3a52-5b0e-4c1d-9a53-2f1f0f6f9c11", title: "Harbour plan" };
const calls = (start: string) => mocks.execute.mock.calls.filter(([sql]) => sql.startsWith(start));

beforeEach(() => {
  mocks.execute.mockClear();
  mocks.content = line("the harbour plan");
});

it("writes the link, its edge and the note's date, and undoes the text", async () => {
  const before = mocks.content;
  const change = await linkNoteMention("b1", PAGE);
  expect(mocks.content).toContain('"entityRef"');
  expect(calls("INSERT")).toHaveLength(1);
  expect(calls("INSERT")[0][1]).toEqual(expect.arrayContaining(["b1", PAGE.id]));
  expect(calls("UPDATE pages")[0][1]).toEqual(["p2"]);
  await unlinkNoteMention("b1", change!);
  expect(mocks.content).toBe(before);
});

it("leaves the block alone when it was edited since", async () => {
  const change = await linkNoteMention("b1", PAGE);
  mocks.content = line("something newer");
  await unlinkNoteMention("b1", change!);
  expect(mocks.content).toBe(line("something newer"));
});

it("does nothing when the mention is gone", async () => {
  mocks.content = line("nothing");
  expect(await linkNoteMention("b1", PAGE)).toBeNull();
  expect(mocks.execute).not.toHaveBeenCalled();
});
