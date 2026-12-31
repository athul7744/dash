import { describe, expect, it } from "vitest";

import type { ArticlePart } from "@/lib/bookmarks/article";
import { extractArticle } from "@/lib/bookmarks/extract-article";

/** Taking the article out of a web page. */

const filler = Array.from({ length: 6 }, (_, n) => `<p>Paragraph ${n} says that a kettle on the stove, left alone for a while, will sing before anyone in the house remembers it was there.</p>`).join("");
const read = (body: string, head = "") => extractArticle(`<html><head><title>T</title>${head}</head><body><nav><a href="/">Home</a></nav><article>${body}${filler}</article></body></html>`, "https://example.com/blog/post");
const text = (part: ArticlePart) => ("runs" in part ? part.runs.map((run) => run.text).join("") : part.src);
const first = (body: string, head?: string) => read(body, head)!.parts.filter((part) => !text(part).startsWith("Paragraph"));

describe("extractArticle", () => {
  it("keeps each kind of part, in order", () => {
    const parts = first("<h2>A <b>heading</b></h2><p>Some   words\n here.</p><blockquote><p>Said so</p></blockquote><pre>\nlet a = 1;\n  b();\n</pre><ul><li>One<ul><li>Inner</li></ul></li></ul><ol><li><p>First</p><p>More</p></li><li>Second</li></ol>");
    expect(parts.map((part) => [part.kind, text(part)])).toEqual([
      ["heading", "A heading"],
      ["text", "Some words here."],
      ["quote", "Said so"],
      ["code", "let a = 1;\n  b();"],
      ["item", "One"],
      ["item", "Inner"],
      ["item", "First"],
      ["item", "More"],
      ["item", "Second"],
    ]);
    expect(parts.slice(4).map((part) => part.kind === "item" && [part.depth, part.marker])).toEqual([[0, undefined], [1, undefined], [0, "1."], [0, undefined], [0, "2."]]);
  });

  it("keeps the look of words, and links as whole web addresses", () => {
    expect(first('<p>Plain <strong>bold</strong> <em>and</em> <code>x()</code>, <a href="../about">about</a>.<br>Next line</p>')[0]).toEqual({
      kind: "text",
      runs: [
        { text: "Plain " },
        { text: "bold", bold: true },
        { text: " " },
        { text: "and", italic: true },
        { text: " " },
        { text: "x()", code: true },
        { text: ", " },
        { text: "about", href: "https://example.com/about" },
        { text: ".\nNext line" },
      ],
    });
  });

  it("keeps nothing that could run", () => {
    const kept = JSON.stringify(first('<p>Press <a href="javascript:alert(1)">this</a><script>alert(2)</script><img src="data:image/png;base64,AA" onerror="alert(3)"></p><iframe src="https://evil.example"></iframe>'));
    expect(kept).toContain("Press this");
    expect(kept).not.toMatch(/alert|data:|evil/);
  });

  it("keeps pictures but not icons, and reads a table row as one line", () => {
    const parts = first('<p>Look: <img src="/a.png" alt="A cat"> there</p><img src="/dot.gif" width="1"><table><tbody><tr><td>Tea</td><td>3 min</td></tr></tbody></table>');
    expect(parts.map(text)).toEqual(["Look:", "https://example.com/a.png", "there", "Tea | 3 min"]);
  });

  it("follows the page's own base address, and names who wrote it", () => {
    const article = read('<p><a href="x">Link</a> to it</p>', '<base href="https://cdn.example.com/dir/"><meta name="author" content="Ada  Byron">')!;
    expect(article.parts[0]).toMatchObject({ runs: [{ href: "https://cdn.example.com/dir/x" }, {}] });
    expect(article.byline).toBe("Ada Byron");
    expect(article.words).toBeGreaterThan(100);
  });

  it.each(["", "<html><body><div id=root></div></body></html>", "<html><body><p>Please sign in to go on.</p></body></html>"])("finds no article in %j", (html) => {
    expect(extractArticle(html, "https://example.com/")).toBeNull();
  });
});
