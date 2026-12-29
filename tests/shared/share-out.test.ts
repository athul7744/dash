/// <reference types="vitest/globals" />

import { bookmarkAsText, quoteAsText } from "@/lib/shared/share-out";

it("shares a quote with who said it and where, and without link codes", () => {
  const text = "Ask [[Asha|note:0f0f0f0f-0000-4000-8000-000000000000]] first ";
  expect(quoteAsText({ text, author: "Me", link: "https://a.example" })).toBe("“Ask Asha first”\n— Me\nhttps://a.example");
  expect(quoteAsText({ text: "Alone", author: "", link: "" })).toBe("“Alone”");
});

it("shares a bookmark's address once", () => {
  expect(bookmarkAsText({ title: "Example", url: "https://a.example" })).toBe("Example\nhttps://a.example");
  expect(bookmarkAsText({ title: "https://a.example", url: "https://a.example" })).toBe("https://a.example");
});
