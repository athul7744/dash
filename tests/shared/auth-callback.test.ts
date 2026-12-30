/// <reference types="vitest/globals" />

/** Where the sign-in callback sends someone once their code is accepted. */

const h = vi.hoisted(() => ({ error: null as { message: string } | null }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { exchangeCodeForSession: async () => ({ error: h.error }) } }) }));

import { GET } from "@/app/auth/callback/route";

const landing = async (query: string) => (await GET(new Request(`https://dash.test/auth/callback?${query}`))).headers.get("location");

beforeEach(() => { h.error = null; });

it("opens the page that was asked for", async () => {
  expect(await landing(`code=1&next=${encodeURIComponent("/tasks?new=1")}`)).toBe("https://dash.test/tasks?new=1");
  expect(await landing("code=1")).toBe("https://dash.test/");
});

it.each(["@other.test", ".other.test", "//other.test", "https://other.test"])("never leaves for %j", async (next) => {
  expect(await landing(`code=1&next=${encodeURIComponent(next)}`)).toBe("https://dash.test/");
});

it("goes back to sign-in when the code is refused", async () => {
  h.error = { message: "expired" };
  expect(await landing("code=1&next=/tasks")).toBe("https://dash.test/login");
});
