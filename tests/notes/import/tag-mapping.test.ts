/// <reference types="vitest/globals" />

/**
 * What the import proposes for each tag value.
 *
 * The case that drives the design: in Logseq a tag *is* a page, and in a real
 * vault four of thirteen tag values (`Books To Read`, `Ideas`, `Things To Write`,
 * `Awesome Thoughts`) are also real pages — so those mean both a label and a link.
 */

import {
  buildTagCensus,
  tagActionKind,
  tagNameFor,
  type TagFileInput,
} from "@/lib/notes/import/tag-mapping";

function file(tagValues: string[], hashtags: string[] = []): TagFileInput {
  return { tagValues, hashtags };
}

describe("buildTagCensus", () => {
  it("splits a real tags line and counts files", () => {
    const census = buildTagCensus(
      [file(["Books To Read, life, meta"]), file(["Books To Read, business"])],
      [],
      [],
    );
    expect(census.map((entry) => [entry.label, entry.files])).toEqual([
      ["Books To Read", 2],
      ["business", 1],
      ["life", 1],
      ["meta", 1],
    ]);
  });

  it("collapses case, keeping the commonest spelling", () => {
    const census = buildTagCensus(
      [file([], ["#Notion", "#Notion"]), file([], ["#notion"])],
      [],
      [],
    );
    expect(census).toHaveLength(1);
    expect(census[0].label).toBe("#Notion".replace("#", ""));
    expect(census[0].variants).toEqual(["Notion", "notion"]);
  });

  it("maps onto an existing tag rather than creating a duplicate", () => {
    const census = buildTagCensus([file(["Business, Business"])], [{ id: "tag-1", name: "business" }], []);
    expect(census[0].suggested).toEqual({ tag: { existingId: "tag-1" }, link: false });
    expect(tagActionKind(census[0].suggested)).toBe("existing");
  });

  it("proposes both a tag and a link when the value is also a page", () => {
    const census = buildTagCensus([file(["Books To Read"])], [], ["Books To Read", "Sapiens"]);
    expect(census[0].isPageTitle).toBe(true);
    expect(census[0].suggested).toEqual({ tag: { createName: "books-to-read" }, link: true });
    expect(tagActionKind(census[0].suggested)).toBe("both");
  });

  it("creates a plain tag for a value used by several files", () => {
    const census = buildTagCensus([file(["meta"]), file(["meta"])], [], []);
    expect(census[0].suggested).toEqual({ tag: { createName: "meta" }, link: false });
  });

  it("makes a tag of a tags:: value even when one file uses it", () => {
    // Someone wrote it as a tag, so leaving it out would lose something they chose.
    const census = buildTagCensus([file(["blockchain"])], [], []);
    expect(census[0].suggested).toEqual({ tag: { createName: "blockchain" }, link: false });
  });

  it("makes a tag of a #hashtag once two files use it", () => {
    const once = buildTagCensus([file([], ["#Reading", "#Reading"])], [], []);
    expect(once[0].source).toBe("hashtag");
    expect(once[0].suggested).toEqual({ tag: null, link: false });
    const twice = buildTagCensus([file([], ["#Reading"]), file([], ["#Reading"])], [], []);
    expect(twice[0].suggested).toEqual({ tag: { createName: "Reading" }, link: false });
  });

  it("treats a value used as a real tag anywhere as a property, not a hashtag", () => {
    const census = buildTagCensus([file(["Reading"]), file([], ["#Reading"])], [], []);
    expect(census[0].source).toBe("property");
  });

  it("does not split a comma inside a reference", () => {
    const census = buildTagCensus([file(["[[Aug 26th, 2020]]"])], [], []);
    expect(census.map((entry) => entry.label)).toEqual(["Aug 26th, 2020"]);
  });
});

describe("tagNameFor", () => {
  it("hyphenates a name the mapping screen never gets to show", () => {
    // A folder name, when folder tagging is on: the screen can't offer a fix for
    // it, so it gets the same treatment it insists on for every other new tag.
    expect(tagNameFor("Things To Write")).toBe("things-to-write");
    expect(tagNameFor("  Books  ")).toBe("Books");
  });
});
