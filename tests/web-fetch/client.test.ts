import { afterEach, expect, it, vi } from "vitest";

import { fetchPageHtml } from "@/lib/web-fetch/client";

const answer = (body: BodyInit, type = "text/html", status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status, headers: { "x-page-type": type } })));
const CAFE = new Uint8Array([0x63, 0x61, 0x66, 0xe9]);

afterEach(() => vi.unstubAllGlobals());

it("reads a page in the encoding its server names, or else the one it names itself", async () => {
  answer(CAFE, "text/html; charset=iso-8859-1");
  expect((await fetchPageHtml("https://example.com/"))?.html).toBe("café");
  answer(new Blob(['<meta charset="windows-1252">', CAFE]));
  expect((await fetchPageHtml("https://example.com/"))?.html).toContain("café");
  answer("café", "text/html; charset=no-such-thing");
  expect((await fetchPageHtml("https://example.com/"))?.html).toBe("café");
});

it("tells an answer with no page in it from no answer", async () => {
  answer("{}", "", 415);
  expect(await fetchPageHtml("https://example.com/a.pdf")).toEqual({ html: "" });
  answer("{}", "", 502);
  expect(await fetchPageHtml("https://example.com/")).toBeNull();
  vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
  expect(await fetchPageHtml("https://example.com/")).toBeNull();
});

it("never asks for a private address", async () => {
  answer("secret");
  expect(await fetchPageHtml("http://192.168.1.1/")).toEqual({ html: "" });
  expect(fetch).not.toHaveBeenCalled();
});
