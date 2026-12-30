/** What a locked note keeps encrypted, and the rules for it. Pure: no database, no keys. */

import { LexoRank } from "lexorank";
import { v5 as uuidv5 } from "uuid";

import { createNoteDocumentFromText, serializeNoteDocument } from "@/lib/notes/notes-content";
import { parseRank } from "@/lib/shared/ranked-order";
import type { JsonValue } from "@/lib/shared/types";

/** The kind of key and of encrypted item that notes use. */
export const NOTE_KEYS = "notes";
export const NOTE_ITEM = "note";

export interface LockedBlock {
  id: string;
  parent_block_id: string | null;
  type: string;
  content: string;
  sort_rank: string;
}

export interface LockedFile {
  id: string;
  name: string;
  mimeType: string;
  /** The key its bytes are encrypted with. */
  keyId: string;
  /** In the text, rather than listed under the note: it goes when nothing shows it. */
  inline: boolean;
}

export interface LockedContent {
  blocks: LockedBlock[];
  properties: Record<string, JsonValue>;
  files: LockedFile[];
}

/** The properties anyone may read. Every other one is private, so a new kind is hidden until it is listed here. */
// `locked` is a read-only note, which has nothing to do with encryption.
const VISIBLE = new Set(["emoji", "favorite", "font", "textSize", "locked", "encrypted"]);

type Properties = Record<string, unknown>;

export function parsePageProperties(raw: unknown): Record<string, JsonValue> {
  if (typeof raw !== "string") return (raw as Record<string, JsonValue>) ?? {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, JsonValue>) : {};
  } catch {
    return {};
  }
}

export const isLocked = (properties: Properties | null | undefined) => properties?.encrypted === true;

export function splitProperties(properties: Record<string, JsonValue>): { visible: Record<string, JsonValue>; hidden: Record<string, JsonValue> } {
  const entries = Object.entries(properties);
  return {
    visible: Object.fromEntries(entries.filter(([key]) => VISIBLE.has(key))),
    hidden: Object.fromEntries(entries.filter(([key]) => !VISIBLE.has(key))),
  };
}

/** Changes the ids of files wherever the note names them. */
export function renameFiles(content: Pick<LockedContent, "blocks" | "properties">, ids: ReadonlyMap<string, string>): Pick<LockedContent, "blocks" | "properties"> {
  if (ids.size === 0) return content;
  const swap = (text: string) => {
    let next = text;
    for (const [from, to] of ids) next = next.replaceAll(from, to);
    return next;
  };
  return {
    blocks: content.blocks.map((block) => ({ ...block, content: swap(block.content) })),
    properties: JSON.parse(swap(JSON.stringify(content.properties))) as Record<string, JsonValue>,
  };
}

/** The files nothing in the note shows any more. */
export function unusedFiles(content: LockedContent): LockedFile[] {
  const text = content.blocks.map((block) => block.content).join("\n") + JSON.stringify(content.properties);
  return content.files.filter((file) => file.inline && !text.includes(file.id));
}

const MERGED_BLOCKS = "6f3c1b0e-52a4-4d0b-9d5e-6a0f5f6f9c11";

/** Something else that holds this note's words: another device's save, or text left unencrypted by an older Dash. */
export interface OtherText {
  /** Names it, so two devices adding the same text give it the same ids. */
  id: string;
  heading: string;
  blocks: LockedBlock[];
  properties: Record<string, JsonValue>;
  files: LockedFile[];
}

/**
 * Adds to a note whatever another copy of it says and it doesn't, under a line
 * saying where that came from. Nothing is dropped. Two devices doing this to the
 * same copies get the same result, or they would go on adding to each other's.
 */
export function addOtherText(note: LockedContent, other: OtherText): LockedContent {
  const known = new Map(note.blocks.map((block) => [block.id, serializeNoteDocument(block.content)]));
  // From the text too: a block can come back later under its old id with other words.
  const newId = (block: Pick<LockedBlock, "id" | "content">) => uuidv5(`${other.id}|${block.id}|${block.content}`, MERGED_BLOCKS);
  const isNew = (block: LockedBlock) => {
    const content = serializeNoteDocument(block.content);
    // An empty line is nothing to keep.
    if (EMPTY.has(content)) return false;
    return known.get(block.id) !== content && !known.has(newId(block));
  };
  const line = (id: string, text: string): LockedBlock => ({ id, parent_block_id: null, type: "text", sort_rank: "", content: serializeNoteDocument(createNoteDocumentFromText(text)) });

  // A property has room for one value, so the other one becomes a line.
  const lost: LockedBlock[] = [];
  const { summary } = other.properties;
  if (typeof summary === "string" && summary.trim() && note.properties.summary !== undefined && note.properties.summary !== summary) lost.push(line("summary", `Summary: ${summary}`));
  const properties = { ...other.properties, ...note.properties };
  if (other.properties.custom !== undefined && note.properties.custom !== undefined) {
    const [theirs, mine] = [parsePageProperties(other.properties.custom), parsePageProperties(note.properties.custom)];
    properties.custom = { ...theirs, ...mine };
    for (const [id, value] of Object.entries(theirs)) {
      const text = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
      if (text && mine[id] !== undefined && mine[id] !== value) lost.push(line(`custom ${id}`, `Property: ${text}`));
    }
  }

  const added = [...lost, ...parentsFirst(other.blocks)].filter(isNew);
  const files = [...note.files, ...other.files.filter((file) => !note.files.some((mine) => mine.id === file.id))];
  if (added.length === 0) return { blocks: note.blocks, properties, files };

  const ids = new Map(added.map((block) => [block.id, newId(block)]));
  // Its id says what it stands above: the same source can add to a note twice.
  const heading = line(`heading ${[...ids.values()].join()}`, other.heading);
  let rank = lastRank(note.blocks);
  const blocks = [heading, ...added].map((block) => {
    const parent = block.parent_block_id === null ? undefined : ids.get(block.parent_block_id);
    // One inside another keeps its place there; the rest go to the end.
    if (!parent) rank = rank.genNext();
    return { ...block, id: ids.get(block.id) ?? newId(block), parent_block_id: parent ?? null, sort_rank: parent ? block.sort_rank : rank.format() };
  });
  return { blocks: [...note.blocks, ...blocks], properties, files };
}

/** Whether adding another copy of the note changed nothing. */
export const saysTheSame = (before: LockedContent, after: LockedContent) =>
  after.blocks === before.blocks && after.files.length === before.files.length && canonical(after.properties) === canonical(before.properties);

/**
 * Puts edits that aren't saved yet onto the text as another device left it. `saved`
 * is what they were made on. Where both changed the same thing the edit stays in
 * place, and what the other device wrote is added like any other copy.
 */
export function reapplyEdits(now: LockedContent, mine: LockedContent, saved: LockedContent, other: Pick<OtherText, "id" | "heading">): LockedContent {
  const text = (block: LockedBlock | undefined) => block && serializeNoteDocument(block.content);
  const row = (block: LockedBlock | undefined) => block && JSON.stringify([block.parent_block_id, block.type, block.content, block.sort_rank]);
  const [before, edited, result] = [saved, mine, now].map(({ blocks }) => new Map(blocks.map((block) => [block.id, block])));
  const lost: LockedBlock[] = [];
  let blocksChanged = false;
  for (const id of new Set([...before.keys(), ...edited.keys()])) {
    const [was, edit, theirs] = [before.get(id), edited.get(id), result.get(id)];
    if (row(was) === row(edit)) continue;
    blocksChanged = true;
    if (theirs && text(theirs) !== text(was) && text(theirs) !== text(edit)) lost.push(theirs);
    if (edit) result.set(id, edit);
    else result.delete(id);
  }

  const lostProperties: Record<string, JsonValue> = {};
  const changedKeys = (from: Properties, to: Properties) => [...new Set([...Object.keys(from), ...Object.keys(to)])].filter((key) => canonical(from[key]) !== canonical(to[key]));
  const put = (target: Properties, key: string, value: unknown) => {
    if (value === undefined) delete target[key];
    else target[key] = value;
  };
  const properties = { ...now.properties };
  for (const key of changedKeys(saved.properties, mine.properties)) {
    if (key !== "custom") {
      if (canonical(now.properties[key]) !== canonical(saved.properties[key]) && now.properties[key] !== undefined) lostProperties[key] = now.properties[key];
      put(properties, key, mine.properties[key]);
      continue;
    }
    const [was, edit, theirs] = [saved, mine, now].map((content) => parsePageProperties(content.properties.custom));
    const custom = { ...theirs };
    const lostCustom: Record<string, JsonValue> = {};
    for (const id of changedKeys(was, edit)) {
      if (canonical(theirs[id]) !== canonical(was[id]) && theirs[id] !== undefined) lostCustom[id] = theirs[id];
      put(custom, id, edit[id]);
    }
    properties.custom = custom;
    if (Object.keys(lostCustom).length > 0) lostProperties.custom = lostCustom;
  }

  const has = (files: readonly LockedFile[], id: string) => files.some((file) => file.id === id);
  const files = [
    ...now.files.filter((file) => !has(saved.files, file.id) || has(mine.files, file.id)),
    ...mine.files.filter((file) => !has(saved.files, file.id) && !has(now.files, file.id)),
  ];
  const content: LockedContent = { blocks: blocksChanged ? [...result.values()] : now.blocks, properties, files };
  return lost.length > 0 || Object.keys(lostProperties).length > 0 ? addOtherText(content, { ...other, blocks: lost, properties: lostProperties, files: [] }) : content;
}

/** One text for equal values, whatever the order of their keys. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_, inner: unknown) =>
    inner && typeof inner === "object" && !Array.isArray(inner) ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1))) : inner,
  ) ?? "";
}

/** Blocks in the order they are read, so a parent comes before what is inside it. */
export function parentsFirst(blocks: readonly LockedBlock[]): LockedBlock[] {
  const ids = new Set(blocks.map((block) => block.id));
  const inside = new Map<string | null, LockedBlock[]>();
  for (const block of blocks) {
    const parent = block.parent_block_id !== null && ids.has(block.parent_block_id) ? block.parent_block_id : null;
    inside.set(parent, [...(inside.get(parent) ?? []), block]);
  }
  const ordered = new Set<LockedBlock>();
  const visit = (parent: string | null) => {
    const siblings = (inside.get(parent) ?? []).map((block) => ({ block, rank: parseRank(block.sort_rank) }));
    siblings.sort((a, b) => (a.rank && b.rank ? a.rank.compareTo(b.rank) : 0));
    for (const { block } of siblings) {
      ordered.add(block);
      visit(block.id);
    }
  };
  visit(null);
  // Blocks inside each other in a loop hang from nothing, and still have to be kept.
  return [...ordered, ...blocks.filter((block) => !ordered.has(block))];
}

const EMPTY = new Set([serializeNoteDocument({ type: "doc", content: [] }), serializeNoteDocument(null)]);

function lastRank(blocks: LockedBlock[]): LexoRank {
  const ranks = blocks.flatMap((block) => (block.parent_block_id === null ? (parseRank(block.sort_rank) ?? []) : []));
  return ranks.reduce((last, rank) => (rank.compareTo(last) > 0 ? rank : last), LexoRank.middle());
}
