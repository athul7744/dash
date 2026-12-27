import { describe, expect, it } from "vitest";

import { canSaveCapture, captureFields, classifyShare, detectPlatform, fitCaptureFields, looksLikeQuote } from "@/lib/shared/capture";
import type { IncomingSharePayload } from "@/lib/shared/share";

function payload(p: Partial<IncomingSharePayload>): IncomingSharePayload {
  return { title: "", text: "", url: "", ...p };
}

describe("detectPlatform", () => {
  it("recognizes common platforms by host", () => {
    expect(detectPlatform("https://www.youtube.com/watch?v=abc")).toBe("youtube");
    expect(detectPlatform("https://youtu.be/abc")).toBe("youtube");
    expect(detectPlatform("https://m.youtube.com/watch?v=abc")).toBe("youtube");
    expect(detectPlatform("https://instagram.com/reel/xyz")).toBe("instagram");
    expect(detectPlatform("https://x.com/user/status/1")).toBe("x");
    expect(detectPlatform("https://twitter.com/user/status/1")).toBe("x");
    expect(detectPlatform("https://www.reddit.com/r/soccer")).toBe("reddit");
    expect(detectPlatform("https://github.com/user/repo")).toBe("github");
  });

  it("returns null for unknown or invalid urls", () => {
    expect(detectPlatform("https://example.com/article")).toBeNull();
    expect(detectPlatform("not a url")).toBeNull();
    expect(detectPlatform("")).toBeNull();
  });
});

describe("looksLikeQuote", () => {
  it("treats short or quoted single-paragraph text as a quote", () => {
    expect(looksLikeQuote("The only way out is through.")).toBe(true);
    expect(looksLikeQuote("“Stay hungry, stay foolish.”")).toBe(true);
  });

  it("treats long or multi-paragraph prose as not a quote", () => {
    expect(looksLikeQuote("a".repeat(400))).toBe(false);
    expect(looksLikeQuote("First paragraph.\n\nSecond paragraph.")).toBe(false);
    expect(looksLikeQuote("")).toBe(false);
  });
});

describe("classifyShare", () => {
  it("routes a shared URL to bookmark with platform", () => {
    const c = classifyShare(payload({ url: "https://youtu.be/abc", title: "A video" }));
    expect(c.target).toBe("bookmark");
    expect(c.link).toBe("https://youtu.be/abc");
    expect(c.platform).toBe("youtube");
  });

  it("extracts a URL embedded in shared text", () => {
    const c = classifyShare(payload({ text: "great read https://example.com/post cheers" }));
    expect(c.target).toBe("bookmark");
    expect(c.link).toBe("https://example.com/post");
    expect(c.platform).toBeNull();
  });

  it("routes short text with no URL to quote", () => {
    const c = classifyShare(payload({ text: "Football is nothing without fans." }));
    expect(c.target).toBe("quote");
    expect(c.link).toBe("");
  });

  it("routes long prose with no URL to note", () => {
    const c = classifyShare(payload({ text: "Intro paragraph.\n\nA second, longer paragraph of prose." }));
    expect(c.target).toBe("note");
  });

  it("falls back to note for an empty payload", () => {
    expect(classifyShare(payload({})).target).toBe("note");
  });
});

describe("captureFields and fitCaptureFields", () => {
  const link = "https://example.com/a";

  it("keeps the words around a link as its note, without the link", () => {
    const fields = captureFields(payload({ text: `read this ${link} later` }), link);
    expect(fields).toMatchObject({ url: link, title: "", text: "read this later" });
  });

  it("does not title a link with its own address", () => {
    expect(captureFields(payload({ title: link }), link).title).toBe("");
    expect(captureFields(payload({ title: "A page" }), link).title).toBe("A page");
  });

  it("gives a task its title from the text, or the link when there is only that", () => {
    expect(fitCaptureFields("task", captureFields(payload({ text: "Buy bread" }), "")).title).toBe("Buy bread");
    expect(fitCaptureFields("task", captureFields(payload({ text: link }), link)).title).toBe(link);
    expect(fitCaptureFields("note", captureFields(payload({ text: "Buy bread" }), "")).title).toBe("");
  });

  it("takes a bare address as a link only when links are asked for", () => {
    const fields = captureFields(payload({ text: "example.com" }), "");
    expect(fitCaptureFields("bookmark", fields)).toMatchObject({ url: "example.com", text: "" });
    expect(fitCaptureFields("note", fields)).toMatchObject({ url: "", text: "example.com" });
    expect(fitCaptureFields("bookmark", captureFields(payload({ text: "two words.here" }), "")).url).toBe("");
  });

  it("cuts a link out of the text and leaves the paragraphs as they were", () => {
    const { text } = captureFields(payload({ text: "First  line\n\nSee https://example.com/a for more\n\nLast" }), "https://example.com/a");
    expect(text).toBe("First  line\n\nSee for more\n\nLast");
  });

  it("needs each target's own field before it can be saved", () => {
    const empty = captureFields(payload({}), "");
    for (const target of ["bookmark", "task", "quote", "note"] as const) expect(canSaveCapture(target, empty)).toBe(false);
    expect(canSaveCapture("quote", { ...empty, title: "x" })).toBe(false);
    expect(canSaveCapture("note", { ...empty, title: "x" })).toBe(true);
  });
});
