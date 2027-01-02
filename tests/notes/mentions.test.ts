/// <reference types="vitest/globals" />

import { extractNoteText, serializeNoteDocument } from "@/lib/notes/notes-content";
import { canBeMentioned, hasMention, linkMentionIn, mentionMatch, mentionProbes } from "@/lib/notes/mentions";

const PAGE = { id: "harbour", title: "Harbour plan" };
const doc = (...content: unknown[]) => serializeNoteDocument({ type: "doc", content });
const text = (value: string, marks?: object[]) => ({ type: "text", text: value, ...(marks ? { marks } : {}) });
const p = (...content: object[]) => ({ type: "paragraph", content });

describe("finding a mention", () => {
  it("takes whole words in any case, not part of one", () => {
    expect(hasMention(doc(p(text("the HARBOUR  plan, again"))), PAGE.title)).toBe(true);
    expect(hasMention(doc(p(text("the harbour planning"))), PAGE.title)).toBe(false);
    expect(hasMention(doc(p(text("Preharbour plan"))), PAGE.title)).toBe(false);
    expect(hasMention(doc(p(text("C++ (notes) too"))), "C++ (notes)")).toBe(true);
  });

  it("leaves links and code alone", () => {
    expect(hasMention(doc(p(text("Harbour plan", [{ type: "link", attrs: { href: "https://a.b" } }]))), PAGE.title)).toBe(false);
    expect(hasMention(doc(p(text("Harbour plan", [{ type: "code" }]))), PAGE.title)).toBe(false);
    expect(hasMention(doc({ type: "codeBlock", content: [text("Harbour plan")] }), PAGE.title)).toBe(false);
    expect(hasMention(doc(p({ type: "entityRef", attrs: { kind: "note", id: "harbour", label: "Harbour plan" } })), PAGE.title)).toBe(false);
  });

  it("skips titles that say nothing", () => {
    for (const title of ["", "Go", "Untitled", "Untitled note (3)"]) expect(canBeMentioned(title), title).toBe(false);
    expect(canBeMentioned("Tea")).toBe(true);
  });

  it("asks SQLite for the plain words it can find in any case", () => {
    expect(mentionProbes("Émile's \"harbour\" plan")).toEqual(["harbour", "mile", "plan"]);
    expect(mentionProbes("東京 旅行")).toEqual(["東京"]);
  });

  it("asks the index only for a title it splits into words as we do", () => {
    expect(mentionMatch('The "harbour" plan')).toBe('body : "The  harbour  plan"');
    expect(mentionMatch("東京 旅行")).toBeNull();
    expect(mentionMatch("→ ★ →")).toBeNull();
  });
});

describe("linking it", () => {
  it("swaps the first mention for a link and keeps the words around it", () => {
    const linked = JSON.parse(linkMentionIn(doc(p(text("See the "), text("harbour plan now, harbour plan", [{ type: "bold" }]))), PAGE)!);
    expect(linked.content[0].content).toEqual([
      { type: "text", text: "See the " },
      { type: "entityRef", attrs: { kind: "note", id: "harbour", label: "Harbour plan" }, marks: [{ type: "bold" }] },
      { type: "text", text: " now, harbour plan", marks: [{ type: "bold" }] },
    ]);
  });

  it("reads as a link to the note, and gives null with nothing to link", () => {
    expect(extractNoteText(linkMentionIn(doc(p(text("harbour plan"))), PAGE)!)).toContain("[[Harbour plan|note:harbour]]");
    expect(linkMentionIn(doc(p(text("nothing here"))), PAGE)).toBeNull();
  });

  it("keeps the colours of a coloured line on the right words", () => {
    // A row holds colours by position, and the link is shorter than the words it takes.
    const row = doc({ ...p(text("harbour plan is red")), attrs: { ink: [[16, 19, "text", "red"]] } });
    expect(JSON.parse(linkMentionIn(row, PAGE)!).content[0].attrs.ink).toEqual([[5, 8, "text", "red"]]);
  });
});
