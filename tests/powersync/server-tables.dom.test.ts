/// <reference types="vitest/globals" />

/** A table newer than the account's project is refused before a row that could never upload is written. */

const h = vi.hoisted(() => ({ answer: { error: null, status: 200 } as { error: { code?: string } | null; status: number }, asked: 0 }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ from: () => ({ select: () => ({ limit: async () => { h.asked++; return h.answer; } }) }) }) }));

import { requireServerTable, ServerOutdatedError } from "@/lib/powersync/server-tables";

beforeEach(() => { window.localStorage.clear(); Object.assign(h, { asked: 0, answer: { error: null, status: 200 } }); });

it("asks a server once, and again only while the table is missing", async () => {
  h.answer = { error: { code: "PGRST205" }, status: 404 };
  await expect(requireServerTable("folders")).rejects.toThrow("needs an update");
  h.answer = { error: null, status: 200 };
  await requireServerTable("folders");
  await requireServerTable("folders");
  expect(h.asked).toBe(2);
});

it("doesn't guess when it can't ask", async () => {
  h.answer = { error: { code: "" }, status: 0 };
  await expect(requireServerTable("folders")).rejects.toBeInstanceOf(ServerOutdatedError);
});
