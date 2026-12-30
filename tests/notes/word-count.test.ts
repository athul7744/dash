/// <reference types="vitest/globals" />

import { serializeNoteDocument } from "@/lib/notes/notes-content";
import { countWords, wordCountLabel } from "@/lib/notes/word-count";

const doc = (...content: unknown[]) => serializeNoteDocument({ type: "doc", content });
const text = (value: string, marks?: object[]) => ({ type: "text", text: value, ...(marks ? { marks } : {}) });
const p = (...content: object[]) => ({ type: "paragraph", content });

describe("countWords", () => {
  it("counts a word once when part of it is bold, and a link chip by its words", () => {
    expect(countWords([doc(p(text("un"), text("believ", [{ type: "bold" }]), text("able, isn't it?")))])).toBe(3);
    expect(countWords([doc(p(text("See "), { type: "entityRef", attrs: { kind: "note", id: "n", label: "Harbour plan" } }, text(" now")))])).toBe(4);
  });

  it("keeps lines and cells apart, and skips punctuation on its own", () => {
    const cell = (value: string) => ({ type: "tableCell", content: [p(text(value))] });
    expect(countWords([doc({ type: "table", content: [{ type: "tableRow", content: [cell("one"), cell("two")] }] })])).toBe(2);
    expect(countWords([doc(p(text("one – two"))), doc(p(text("three"))), null, ""])).toBe(3);
  });

  it("counts words in a language without spaces", () => {
    expect(countWords([doc(p(text("今日は天気がいいです")))])).toBeGreaterThan(2);
  });
});

it("says how long the note takes to read, and nothing for an empty one", () => {
  expect(wordCountLabel(0)).toBeNull();
  expect(wordCountLabel(1)).toBe("1 word, 1 min read");
  expect(wordCountLabel(660)).toBe("660 words, 3 min read");
});
