/// <reference types="vitest/globals" />

/** A page can't redirect this server to a private address, whichever route reads it. */
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }) }));

import { GET as metadata } from "@/app/api/bookmark-metadata/route";
import { GET as page } from "@/app/api/bookmark-page/route";
import { GET as image } from "@/app/api/remote-image/route";

const ask = (route: (request: Request) => Promise<Response>, url = "https://example.com/a") => route(new Request(`https://dash.test/api?url=${encodeURIComponent(url)}`));
const to = (location: string) => new Response(null, { status: 302, headers: { location } });
const routes = [["metadata", metadata], ["page", page], ["image", image]] as const;
const fetched = vi.fn();
beforeEach(() => {
  fetched.mockReset();
  vi.stubGlobal("fetch", fetched);
});
afterEach(() => vi.unstubAllGlobals());

it.each(routes)("%s: stops at a redirect to a private address", async (_, route) => {
  fetched.mockImplementation(async (url: URL) => (url.pathname === "/a" ? to("/b") : to("http://[::1]:3000/secret")));
  const res = await ask(route);
  expect(fetched.mock.calls.map(([url]) => String(url))).toEqual(["https://example.com/a", "https://example.com/b"]);
  expect(await res.text()).not.toContain("secret");
});

it.each(routes)("%s: gives up on endless redirects", async (_, route) => {
  fetched.mockImplementation(async () => to("/again"));
  await ask(route);
  expect(fetched).toHaveBeenCalledTimes(6);
});

it("still follows an ordinary redirect", async () => {
  fetched.mockImplementation(async (url: URL) =>
    url.pathname === "/a" ? to("https://cdn.example.org/b") : new Response("<head><title>Moved</title></head>", { headers: { "content-type": "text/html" } }));
  expect(await (await ask(metadata)).json()).toMatchObject({ title: "Moved" });
  fetched.mockImplementation(async (url: URL) => (url.pathname === "/a" ? to("https://cdn.example.org/b.png") : new Response("bytes", { headers: { "content-type": "image/png" } })));
  expect(await (await ask(image)).text()).toBe("bytes");
});

it("refuses a private address outright", async () => {
  for (const [, route] of routes) expect((await ask(route, "http://127.0.0.1/")).status).toBe(400);
  expect(fetched).not.toHaveBeenCalled();
});
