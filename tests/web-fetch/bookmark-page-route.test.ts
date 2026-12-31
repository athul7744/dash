/// <reference types="vitest/globals" />

/** The web's page proxy: who may use it, where it may go, and how it answers. */
const h = vi.hoisted(() => ({ user: { id: "u1" } as object | null }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: h.user } }) } }) }));

import { GET } from "@/app/api/bookmark-page/route";

const ask = (url: string) => GET(new Request(`https://dash.test/api/bookmark-page?url=${encodeURIComponent(url)}`));
const html = (text: string) => new Response(text, { headers: { "content-type": "text/html; charset=latin1" } });
const fetched = vi.fn();
beforeEach(() => {
  h.user = { id: "u1" };
  fetched.mockReset();
  vi.stubGlobal("fetch", fetched);
});
afterEach(() => vi.unstubAllGlobals());

it("gives the page as a file, never as a page of Dash's own", async () => {
  fetched.mockResolvedValue(html("<p>Hi</p>"));
  const res = await ask("https://example.com/");
  expect(await res.text()).toBe("<p>Hi</p>");
  expect([res.headers.get("content-type"), res.headers.get("x-content-type-options"), res.headers.get("x-page-type")]).toEqual(["application/octet-stream", "nosniff", "text/html; charset=latin1"]);
});

it("needs a session", async () => {
  h.user = null;
  expect((await ask("https://example.com/")).status).toBe(401);
  expect(fetched).not.toHaveBeenCalled();
});

it("follows a redirect, but not to a private host", async () => {
  fetched.mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: "/new" } })).mockResolvedValueOnce(html("moved"));
  expect(await (await ask("https://example.com/old")).text()).toBe("moved");
  expect(String(fetched.mock.calls[1][0])).toBe("https://example.com/new");

  fetched.mockReset().mockResolvedValue(new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest" } }));
  expect((await ask("https://example.com/")).status).toBe(400);
  expect(fetched).toHaveBeenCalledTimes(1);
});

it("tells an answer with no page in it from no answer", async () => {
  fetched.mockResolvedValueOnce(new Response("no", { status: 404 }));
  expect((await ask("https://example.com/")).status).toBe(415);
  fetched.mockRejectedValueOnce(new Error("timeout"));
  expect((await ask("https://example.com/")).status).toBe(502);
});
