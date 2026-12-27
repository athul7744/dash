/// <reference types="vitest/globals" />

export {};

import { deriveBlockEntity, deriveNotePage, deriveOccurrence, deriveTask } from "@/lib/search/derive-text";

describe("deriveTask", () => {
  it("strips ref tokens from the title and folds tag names + link into aux", () => {
    const doc = deriveTask(
      {
        id: "t1",
        title: "Call [[Alice|note:abc]] about the deal",
        link: "https://example.com",
      },
      "work urgent",
    );
    expect(doc).toMatchObject({ kind: "task", id: "t1", body: "" });
    expect(doc.title).toBe("Call Alice about the deal");
    expect(doc.aux).toContain("work urgent");
    expect(doc.aux).toContain("https://example.com");
  });

  it("empty tags + title fall back cleanly", () => {
    const doc = deriveTask({ id: "t2", title: null, link: null });
    expect(doc.title).toBe("Untitled task");
    expect(doc.aux).toBe("");
  });
});

describe("deriveNotePage", () => {
  it("aggregates title + every block's plain text", () => {
    const blocks = [
      JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "hello world" }] }] }),
      JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "second block" }] }] }),
    ];
    const doc = deriveNotePage({ id: "p1", title: "My Page" }, blocks);
    expect(doc.kind).toBe("note");
    expect(doc.title).toBe("My Page");
    expect(doc.body).toContain("hello world");
    expect(doc.body).toContain("second block");
  });

  it("reads a link as its label, so a result never shows the link's code", () => {
    const linked = { type: "entityRef", attrs: { label: "Reading list", kind: "note", id: "0b3b550d-1111-4111-8111-000000000001" } };
    const doc = deriveNotePage({ id: "p1", title: "Lisbon" }, [
      JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Books are on the" }, linked] }] }),
    ]);
    expect(doc.body).toBe("Books are on the Reading list");
  });

  it("falls back to Untitled note and empty body", () => {
    const doc = deriveNotePage({ id: "p2", title: "  " }, []);
    expect(doc.title).toBe("Untitled note");
    expect(doc.body).toBe("");
  });
});

describe("deriveBlockEntity", () => {
  it("bookmark: title falls back to host, url + host + tag names in aux", () => {
    const doc = deriveBlockEntity(
      "bookmark",
      { id: "b1", content: JSON.stringify({ url: "https://news.example.com/story", title: "", note: "read later" }) },
      "reading",
    );
    expect(doc.title).toBe("news.example.com");
    expect(doc.body).toBe("read later");
    expect(doc.aux).toContain("news.example.com");
    expect(doc.aux).toContain("reading");
  });

  it.each([
    ["bookmark", { url: "https://a.example", title: "A", note: "Read before [[Lisbon|note:abc]]" }, "Read before Lisbon"],
    ["quote", { text: "As [[Ann|note:abc]] says" }, "As Ann says"],
  ] as const)("%s: a link in the body reads as its label", (kind, content, body) => {
    expect(deriveBlockEntity(kind, { id: "x", content: JSON.stringify(content) }).body).toBe(body);
  });

  it("quote: text becomes title + body, author is aux", () => {
    const doc = deriveBlockEntity("quote", {
      id: "q1",
      content: JSON.stringify({ text: "Stay hungry", author: "Jobs" }),
    });
    expect(doc.title).toBe("Stay hungry");
    expect(doc.body).toBe("Stay hungry");
    expect(doc.aux).toBe("Jobs");
  });

  it("occurrence: pulls subject + text fields from content", () => {
    const doc = deriveOccurrence({
      id: "o1",
      content: JSON.stringify({ at: "2026-01-02T09:00:00Z", action: "ran", place: "park", note: "5k", subjectId: "s1", subjectKind: "event" }),
    });
    expect(doc).toEqual({ occId: "o1", thingId: "s1", thingKind: "event", at: "2026-01-02T09:00:00Z", action: "ran", place: "park", note: "5k" });
  });

  it("event: title stripped of refs, tag names in aux", () => {
    const doc = deriveBlockEntity(
      "event",
      { id: "e1", content: JSON.stringify({ title: "Gym [[Yoga|note:abc]]" }) },
      "health",
    );
    expect(doc.title).toBe("Gym Yoga");
    expect(doc.aux).toBe("health");
  });
});
