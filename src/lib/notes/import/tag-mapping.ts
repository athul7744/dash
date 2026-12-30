/**
 * What to do with each tag value the vault uses.
 *
 * In Logseq a tag *is* a page, so `tags:: Books To Read` is both a label and a
 * link — and in a real vault several tag values are also real pages. That's why a
 * value can become a tag, a `[[link]]`, or both, decided per value in the import
 * dialog rather than guessed.
 */

import { normalizeTitleKey } from "@/lib/links/tokens";

import { splitPropertyList } from "./page-properties";

/** A `#tag` in the text becomes one of Dash's tags once this many notes use it. */
const HASHTAG_FILES = 2;

export interface TagDecision {
  /** null → don't tag. Otherwise map to an existing tag or create one. */
  tag: null | { existingId: string } | { createName: string };
  /** Also add a `[[Value]]` link, which is what the value means in Logseq. */
  link: boolean;
}

export type TagSource = "property" | "hashtag";

export interface TagCensusEntry {
  /** Case-insensitive identity, so `#Notion` and `#notion` are one entry. */
  valueId: string;
  label: string;
  variants: string[];
  files: number;
  source: TagSource;
  /** The value is also a page — the case where a link is the truer reading. */
  isPageTitle: boolean;
  suggested: TagDecision;
}

export interface ExistingTag {
  id: string;
  name: string;
}

export interface TagFileInput {
  /** Raw values from every `tags::`-ish property on the file. */
  tagValues: string[];
  /** Bare `#tag` words found in the body. */
  hashtags: string[];
}

export function buildTagCensus(
  files: readonly TagFileInput[],
  existingTags: readonly ExistingTag[],
  pageTitles: readonly string[],
): TagCensusEntry[] {
  const collected = new Map<string, { spellings: Map<string, number>; files: number; source: TagSource }>();

  const record = (raw: string, source: TagSource, seenInFile: Set<string>) => {
    const label = raw.trim();
    const id = normalizeTitleKey(label);
    if (!id) return;
    const entry = collected.get(id) ?? { spellings: new Map(), files: 0, source };
    entry.spellings.set(label, (entry.spellings.get(label) ?? 0) + 1);
    if (!seenInFile.has(id)) {
      entry.files += 1;
      seenInFile.add(id);
    }
    // A value used as a real tag anywhere outranks an incidental hashtag.
    if (source === "property") entry.source = "property";
    collected.set(id, entry);
  };

  for (const file of files) {
    const seenInFile = new Set<string>();
    for (const value of file.tagValues) {
      for (const item of splitPropertyList(value)) record(item, "property", seenInFile);
    }
    for (const hashtag of file.hashtags) record(hashtag.replace(/^#/, ""), "hashtag", seenInFile);
  }

  const tagByName = new Map(existingTags.map((tag) => [normalizeTitleKey(tag.name), tag]));
  const titleSet = new Set(pageTitles.map((title) => normalizeTitleKey(title)));

  return [...collected.entries()]
    .map(([valueId, entry]) => {
      const variants = [...entry.spellings.entries()].sort((a, b) => b[1] - a[1]).map(([spelling]) => spelling);
      const label = variants[0] ?? valueId;
      const isPageTitle = titleSet.has(valueId);
      return {
        valueId,
        label,
        variants,
        files: entry.files,
        source: entry.source,
        isPageTitle,
        suggested: suggestDecision({ label, files: entry.files, source: entry.source, isPageTitle, tagByName, valueId }),
      };
    })
    .sort((a, b) => b.files - a.files || a.label.localeCompare(b.label));
}

/** The name a tag is made under. Dash's `tag:` search stops at a space, so it can't have one. */
export function tagNameFor(label: string): string {
  const name = label.trim();
  return /\s/.test(name) ? name.replace(/\s+/g, "-").toLowerCase() : name;
}

function suggestDecision({
  label,
  files,
  source,
  isPageTitle,
  tagByName,
  valueId,
}: {
  label: string;
  files: number;
  source: TagSource;
  isPageTitle: boolean;
  tagByName: Map<string, ExistingTag>;
  valueId: string;
}): TagDecision {
  const existing = tagByName.get(valueId) ?? tagByName.get(normalizeTitleKey(tagNameFor(label)));
  // Used once in a sentence, a `#tag` is only a word. In a `tags::` line it was meant as one.
  if (source === "hashtag" && !existing && files < HASHTAG_FILES) return { tag: null, link: false };

  return {
    tag: existing ? { existingId: existing.id } : { createName: tagNameFor(label) },
    // On a `tags::` line the value is also a link, which would go with the line.
    link: source === "property" && isPageTitle,
  };
}

/** The five choices the dialog offers, derived from a decision. */
export type TagActionKind = "existing" | "create" | "link" | "both" | "ignore";

export function tagActionKind(decision: TagDecision): TagActionKind {
  if (!decision.tag) return decision.link ? "link" : "ignore";
  if (decision.link) return "both";
  return "existingId" in decision.tag ? "existing" : "create";
}
