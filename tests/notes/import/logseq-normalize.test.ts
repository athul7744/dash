/// <reference types="vitest/globals" />

/**
 * Logseq syntax → plain markdown. Fixtures are lifted from a real vault
 * (`pages/Books/Sapiens.md`, `pages/Home.md`, `pages/Knowledge.md`), because the
 * shapes that actually break a parser — a property whose value holds a comma, a
 * bullet carrying several paragraphs — aren't the ones you invent.
 */

import { normalizeLogseqMarkdown, readDayFormat } from "@/lib/notes/import/logseq-normalize";

describe("page properties", () => {
  it("splits the leading property block off a real page", () => {
    const result = normalizeLogseqMarkdown(
      [
        "tags:: Books To Read, life, meta",
        "name:: Sapiens",
        "Author:: [[Yuval Noah Harari]]",
        "Date:: [[Jul 9th, 2018]] ",
        "Status:: #Reading",
        "",
        "- A note about the book",
      ].join("\n"),
    );

    expect(result.properties).toEqual([
      { key: "tags", value: "Books To Read, life, meta" },
      { key: "name", value: "Sapiens" },
      { key: "Author", value: "[[Yuval Noah Harari]]" },
      { key: "Date", value: "[[Jul 9th, 2018]]" },
      { key: "Status", value: "#Reading" },
    ]);
    expect(result.body).toBe("- A note about the book");
  });

  it("reads a property-only page and leaves an empty body", () => {
    const result = normalizeLogseqMarkdown("banner:: ../assets/photo.jpg\nicon:: 💡\n");
    expect(result.properties.map((p) => p.key)).toEqual(["banner", "icon"]);
    expect(result.body).toBe("");
  });

  it("takes a property written as the first bullet", () => {
    const result = normalizeLogseqMarkdown("- tags:: Awesome Thoughts\n- Real content");
    expect(result.properties).toEqual([{ key: "tags", value: "Awesome Thoughts" }]);
    expect(result.body).toBe("- Real content");
  });

  it("does not treat prose as a page property", () => {
    const result = normalizeLogseqMarkdown("- Some thought\ntags:: not a page property");
    expect(result.properties).toEqual([]);
    // It belongs to that line, and someone wrote it, so it stays as words.
    expect(result.body).toBe("- Some thought\ntags: not a page property");
  });

  it("strips block-level bookkeeping", () => {
    const result = normalizeLogseqMarkdown(
      ["- A bullet", "  id:: 664f1a2b-0000-4000-8000-000000000000", "  collapsed:: true", "- Another"].join("\n"),
    );
    expect(result.body).toBe("- A bullet\n- Another");
  });

  it("leaves a property-shaped line inside a code fence alone", () => {
    const result = normalizeLogseqMarkdown(["- Example", "  ```yaml", "  key:: value", "  ```"].join("\n"));
    expect(result.body).toContain("key:: value");
  });
});

describe("task markers", () => {
  it("maps open and closed markers to checkboxes", () => {
    const result = normalizeLogseqMarkdown(
      ["- TODO Buy milk", "- DOING Write draft", "- LATER Read paper", "- DONE Pay rent", "- CANCELED Old idea"].join("\n"),
    );
    expect(result.body.split("\n")).toEqual([
      "- [ ] Buy milk",
      "- [ ] Write draft",
      "- [ ] Read paper",
      "- [x] Pay rent",
      "- [x] ~~Old idea~~",
    ]);
  });

  it("maps a nested marker and keeps its indentation", () => {
    const result = normalizeLogseqMarkdown("- Parent\n\t- TODO Child");
    expect(result.body).toBe("- Parent\n\t- [ ] Child");
  });

  it("keeps a priority marker as text", () => {
    expect(normalizeLogseqMarkdown("- TODO [#A] Urgent thing").body).toBe("- [ ] [#A] Urgent thing");
  });

  it("says when a task is planned, and drops the clock Logseq kept", () => {
    const result = normalizeLogseqMarkdown(
      ["- TODO Book the ferry", "  SCHEDULED: <2026-09-01 Tue 10:00 .+1w>", "  DEADLINE: <2026-09-05 Sat>", "  :LOGBOOK:", "  CLOCK: [2026-08-01 Sat 10:00:00]", "  :END:", "- next"].join("\n"),
    );
    expect(result.body).toBe("- [ ] Book the ferry · Scheduled {Sep 1, 2026} 10:00, every week · Due {Sep 5, 2026}\n- next");
    expect(result.tasks).toBe(1);
  });

  it("leaves a bare word that only looks like a marker", () => {
    const result = normalizeLogseqMarkdown("- TODOS are piling up");
    expect(result.body).toBe("- TODOS are piling up");
  });
});

describe("macros and references", () => {
  it("keeps bullets that start indented under a plain heading as bullets", () => {
    const { body } = normalizeLogseqMarkdown("## Arrays\n\t- one\n\t\t- deeper\n- ---\n- ## Stack\n\t- two");
    expect(body.trim().split("\n").filter(Boolean)).toEqual(["## Arrays", "- one", "\t- deeper", "- ---", "- ## Stack", "\t- two"]);
  });

  it("turns embeds into plain links, as the real Home page needs", () => {
    const result = normalizeLogseqMarkdown(["- {{embed [[Awesome Thoughts]]}}", "- {{embed [[Ideas]]}}"].join("\n"));
    expect(result.body.split("\n")).toEqual(["- [[Awesome Thoughts]]", "- [[Ideas]]"]);
  });

  it("normalizes an image embed", () => {
    expect(normalizeLogseqMarkdown("- ![[assets/x.png]]").body).toBe("- ![](assets/x.png)");
  });

  it("keeps what it can't translate, and counts it", () => {
    const result = normalizeLogseqMarkdown(
      ["- {{query [[Books To Read]]}}", "- {{renderer :chart}}", "- {{video https://youtube.com/shorts/abc}}", "- [plan](../assets/plan.pdf)"].join("\n"),
    );
    expect(result.body.split("\n")).toEqual(["- {{query [[Books To Read]]}}", "- {{renderer :chart}}", "- https://youtube.com/shorts/abc", "- plan"]);
    expect(Object.fromEntries(result.notes.map((n) => [n.kind, n.count]))).toEqual({ query: 1, macro: 1, file: 1 });
  });

  it("finds tags in any script, and not numbers or colors", () => {
    const result = normalizeLogseqMarkdown("- #été and #旅行, #[[two words]], issue #12, color #ff0000\n- ## A heading");
    expect(result.hashtags).toEqual(["two words", "été", "旅行"]);
  });

  it("puts a picture inside a sentence on a line of its own", () => {
    const { body } = normalizeLogseqMarkdown("- before ![map](../assets/My map (1).png){:height 20} after");
    expect(body).toBe("- before after\n\n  ![map](<../assets/My map (1).png>)");
  });

});

describe("Logseq's own blocks", () => {
  it("reads on after a code block in a bullet", () => {
    // Its opening fence sits behind the dash. Missed, everything below counted as code.
    const result = normalizeLogseqMarkdown(["- ```js", "  key:: value", "  ```", "- TODO after"].join("\n"));
    expect(result.body).toBe("- ```js\n  key:: value\n  ```\n- [ ] after");
  });

  it("turns org blocks into quotes, callouts and code", () => {
    const org = (kind: string, text: string) => normalizeLogseqMarkdown([`- #+BEGIN_${kind}`, `  ${text}`, `  #+END_${kind.split(" ")[0]}`].join("\n")).body;
    expect(org("QUOTE", "words")).toBe("- > words");
    expect(org("WARNING", "mind")).toBe("- > [!WARNING]\n  > mind");
    expect(org("SRC python", "print(1)")).toBe("- ```python\n  print(1)\n  ```");
  });

  it("numbers what Logseq draws as a numbered list", () => {
    const item = (text: string) => [`- ${text}`, "  logseq.order-list-type:: number"];
    expect(normalizeLogseqMarkdown([...item("one"), ...item("two")].join("\n")).body).toBe("- 1. one\n- 2. two");
  });
});

describe("links across a vault", () => {
  const ID = "664f1a2b-0000-4000-8000-000000000000";
  const links = {
    pageId: (title: string) => (title.toLowerCase() === "tom reed" ? "p-tom" : undefined),
    block: (id: string) => (id === ID ? { text: "a line", page: "Tom Reed" } : undefined),
    page: "Here",
  };
  const read = (text: string) => normalizeLogseqMarkdown(text, links).body;

  it("links to a note by its file, with Notion's id on the name or cut short by it", () => {
    const id = "72125a08e00d457f888bf645d230c1b7";
    const known = { ...links, pageId: (title: string) => ({ "Lecture 1": "l1", "Intro to Python": "intro" })[title] };
    const line = (text: string) => normalizeLogseqMarkdown(text, known).body;
    expect(line(`- [First](Course%20${id}/Lecture%201%20${id}.md)`)).toBe("- [[First|note:l1]]");
    expect(line(`- [Intro to Python](Intro%20to%20Pyth%20${id}.md)`)).toBe("- [[Intro to Python|note:intro]]");
    expect(line("- [Gone](other/Gone.md)")).toBe("- Gone");
    expect(line("- [Site](https://example.com/readme.md)")).toBe("- [Site](https://example.com/readme.md)");
  });

  it("links to a note by its id, whatever it ends up being called", () => {
    expect(read("- met [[tom reed]]")).toContain("p-tom");
    expect(read("- [him]([[Tom Reed]])")).toContain("p-tom");
    expect(read("- [[Nobody]]")).toBe("- [[Nobody]]");
  });

  it("writes out a line another one points at, with a link to its note", () => {
    const body = read(`- see ((${ID}))`);
    expect(body).toContain("see a line (");
    expect(body).toContain("p-tom");
    expect(read(`- see ((${ID.replace("664f", "0000")}))`)).toContain("((0000");
  });

  it("makes a link to a day a date", () => {
    expect(read("- on [[Sep 12th, 2026]]")).toBe("- on {Sep 12, 2026}");
    const format = readDayFormat('{:journal/page-title-format "dd.MM.yyyy"}');
    expect(normalizeLogseqMarkdown("- on [[12.09.2026]]", { ...links, dayFormat: format }).body).toBe("- on {Sep 12, 2026}");
  });
});

describe("structure is left to the markdown parser", () => {
  it("preserves a bullet carrying several paragraphs, as Knowledge.md does", () => {
    const source = [
      "- **Knowledge-Based Agents**",
      "\t- These are agents that reason.",
      "\t  ",
      "\t  What does reasoning mean?",
      "\t  ",
      "\t  1. If it didn't rain, Harry visited Hagrid.",
      "- **Sentence**",
    ].join("\n");
    expect(normalizeLogseqMarkdown(source).body).toBe(source);
  });

  it("leaves dividers, tables and fences untouched", () => {
    const source = ["- ---", "- | a | b |", "  | --- | --- |", "- ```ts", "  const x = 1;", "  ```"].join("\n");
    expect(normalizeLogseqMarkdown(source).body).toBe(source);
  });

  it("normalizes CRLF", () => {
    expect(normalizeLogseqMarkdown("- one\r\n- two").body).toBe("- one\n- two");
  });
});
