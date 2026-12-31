/**
 * Writing a scanned vault into Dash.
 *
 * **Files are written in groups.** Every list on screen is read again after each
 * write, which made a file at a time several times slower. A group that fails is
 * written again file by file, so a bad one costs only itself, and is recorded, not
 * thrown. Nothing slow (reading a file, storing a picture) happens in a write.
 *
 * **Every note's id is known before the first is written**, so a link to a note that
 * comes later, or that gets another title, is right from the start. If the import
 * stops early, links to what never came turn back into text.
 */

import type { JSONContent } from "@tiptap/core";
import { parseISO } from "date-fns";
import { v4 as uuidv4, v5 as uuidv5 } from "uuid";

import { journalPageTitle } from "@/hooks/use-journal";
import type { DbContext, TitleIndex } from "@/lib/links/links";
import { ENTITY_REF_NODE_TYPE, normalizeTitleKey } from "@/lib/links/tokens";
import { DATE_TOKEN_NODE_TYPE } from "@/lib/notes/date-tokens";
import { diffBlocks } from "@/lib/notes/editor/block-diff";
import { decomposeDoc, stampBlockIds } from "@/lib/notes/editor/block-document";
import { reconcileNoteBlockEdges } from "@/lib/notes/notes";
import { systemPageId } from "@/lib/notes/system-pages";
import { db } from "@/lib/powersync/db";
import { getCurrentUserId } from "@/lib/shared/auth";
import { logger } from "@/lib/shared/logger";
import type { JsonValue } from "@/lib/shared/types";
import { getNextRank } from "@/lib/shared/ranked-order";
import { yieldToUI } from "@/lib/shared/utils";
import { discardStoredBytes, insertAttachmentRow, storeFileBytes, type AttachTarget, type StoredBytes } from "@/lib/storage/attachments";
import { BANNER_MAX_WIDTH, boundedImage } from "@/lib/storage/downscale";
import { fetchRemoteImage, imageFileNameFromUrl } from "@/lib/storage/remote-image";
import { setEntityTags } from "@/lib/tags/entity-tags";

import { collectImageNodes, imageSrcOf, isExternalRef, resolveAssetRef, type AssetIndex } from "./asset-index";
import { logseqToBlockNodes } from "./logseq-blocks";
import { normalizeLogseqMarkdown, readLogseqLine, type VaultLinks } from "./logseq-normalize";
import { bannerAlignPercent, builtinFieldFor, isInternalKey, propertyKeyId, splitPropertyList } from "./page-properties";
import { propertyValueFor, type PropertyAction } from "./property-mapping";
import type { ScannedFile, VaultScan } from "./scan-import";
import { tagNameFor, type TagDecision } from "./tag-mapping";
import { planTitles, titleFromVaultPath } from "./title-allocator";

/** Never change it: the ids of imported notes are made from it. */
const NOTE_ID_NAMESPACE = "5f0c6f3e-6a0b-4a53-9d2e-2b8f4f1c7a90";

/** The id a file's note gets, the first time it comes in. */
export const importedNoteId = (userId: string, path: string) => uuidv5(`${userId}|${path}`, NOTE_ID_NAMESPACE);
/** Files per write. */
const WRITE_GROUP = 20;
/** Pages looked through per query when links have to turn back into text. */
const UNLINK_BATCH = 100;
/** A `[[title]]` still standing has no note, so there is nothing to look up. */
const NO_TITLES: TitleIndex = new Map();

export interface ImportMapping {
  /** Property key id → what to do with it. */
  properties: Map<string, PropertyAction>;
  /** Lowercased definition name → definition id, resolved before the run. */
  definitionIds: Map<string, string>;
  /** Tag value id → what to do with it. */
  tags: Map<string, TagDecision>;
  /** Lowercased tag name → tag id, resolved before the run. */
  tagIds: Map<string, string>;
  /** Also tag each page with the folder it came from. */
  tagFolders: boolean;
  /** Keep a copy of pictures at a web address. Off, they need the network each time they are seen. */
  downloadRemoteImages: boolean;
}

export interface ImportFailure {
  path: string;
  message: string;
}

export interface ImportResult {
  /** The notes made. */
  pageIds: string[];
  /** How many days of the journal got something. */
  days: number;
  /** Pictures stored. */
  images: number;
  /** Pictures named in what came in that couldn't be stored. */
  missingImages: number;
  failures: ImportFailure[];
  /** Files not reached, when it was stopped. */
  left: number;
  /** Identifies this run on every page it wrote to, so it can be undone later. */
  batchId: string;
}

export interface ExistingPage {
  id: string;
  /** Empty for one a new note can share its title with: a journal day, or one in the Trash. */
  title: string;
  /** The vault file it came from, when an import made it. */
  importedFrom?: string;
}

export interface RunImportOptions {
  /** Every page there is: a new title can't be one of theirs, and a link can lead to them. */
  existingPages: readonly ExistingPage[];
  onProgress?: (done: number, total: number) => void;
  /** Stops after the file being written. What is in stays. */
  signal?: AbortSignal;
}

/** Identifies one import run across every page it writes to. */
interface ImportBatch {
  id: string;
  at: string;
}

export async function runMarkdownImport(
  files: readonly ScannedFile[],
  { assets, blocks, dayFormat }: Pick<VaultScan, "assets" | "blocks" | "dayFormat">,
  mapping: ImportMapping,
  options: RunImportOptions,
): Promise<ImportResult> {
  const batch: ImportBatch = { id: uuidv4(), at: new Date().toISOString() };
  const result: ImportResult = { pageIds: [], days: 0, images: 0, missingImages: 0, failures: [], left: 0, batchId: batch.id };

  const notes = files.filter((file) => !file.day);
  const titles = planTitles(mapping.properties.get("title")?.kind === "builtin" ? notes : notes.map((file) => ({ ...file, properties: [] })), options.existingPages.map((page) => page.title));
  // An id made from the file's own path: if the system ends the app halfway, links to the notes
  // that hadn't come yet work once the rest is imported. A second copy needs another id.
  const taken = new Set(options.existingPages.map((page) => page.id));
  const userId = await getCurrentUserId();
  const ids = new Map(
    notes.map((file) => {
      const id = importedNoteId(userId, file.path);
      return [file.path, taken.has(id) ? uuidv4() : id];
    }),
  );
  const idByTitle = indexTitles(notes, titles, ids, options.existingPages);

  const written: string[] = [];
  let group: PreparedFile[] = [];
  const flush = async () => {
    const files = group;
    group = [];
    const { landed, failures } = await writeGroup(files, batch);
    for (const file of landed) {
      written.push(file.pageId);
      result.images += file.stored.length;
      result.missingImages += file.missing;
    }
    result.pageIds.push(...landed.flatMap((file) => (file.entry.day ? [] : [file.pageId])));
    result.failures.push(...failures);
  };

  // Notes first: if it stops early, the links from the days still lead somewhere.
  for (const [index, entry] of [...notes, ...files.filter((file) => file.day)].entries()) {
    if (options.signal?.aborted) {
      result.left = files.length - index;
      break;
    }
    try {
      const plan = titles.get(entry.path);
      const links: VaultLinks = {
        pageId: (title) => idByTitle.get(normalizeTitleKey(title)),
        block: (id) => blocks.get(id),
        dayFormat,
        page: entry.day ?? plan?.renamedFrom ?? plan?.title ?? entry.title,
      };
      const pageId = entry.day ? systemPageId(userId, "journal", entry.day) : ids.get(entry.path)!;
      group.push(await prepareFile(entry, pageId, plan?.title ?? entry.title, links, assets, mapping, batch));
    } catch (error) {
      result.failures.push(failureOf(entry, error));
    }
    if (group.length >= WRITE_GROUP) await flush();
    options.onProgress?.(index + 1, files.length);
    await yieldToUI();
  }
  await flush();
  result.days = new Set(written).size - result.pageIds.length;

  const landed = new Set(result.pageIds);
  const lost = new Set([...ids.values()].filter((id) => !landed.has(id)));
  if (lost.size > 0) await unlinkLost(written, lost);

  return result;
}

/** Every name a `[[link]]` can use → the note it means. Later entries win: a page's own title over another's alias. */
function indexTitles(
  notes: readonly ScannedFile[],
  titles: ReturnType<typeof planTitles>,
  ids: ReadonlyMap<string, string>,
  existing: readonly ExistingPage[],
): Map<string, string> {
  const index = new Map<string, string>();
  const add = (title: string | undefined, id: string) => {
    const key = normalizeTitleKey(title ?? "");
    if (key) index.set(key, id);
  };
  for (const page of existing) add(page.title, page.id);
  // A note that had to be renamed on import is still what the vault calls it.
  for (const page of existing) if (page.importedFrom) add(titleFromVaultPath(page.importedFrom), page.id);
  for (const file of notes) {
    for (const { key, value } of file.properties) {
      if (/^alias(?:es)?$/i.test(key)) for (const alias of splitPropertyList(value)) add(alias, ids.get(file.path)!);
    }
  }
  for (const file of notes) add(file.title, ids.get(file.path)!);
  for (const file of notes) add(titles.get(file.path)?.renamedFrom ?? titles.get(file.path)?.title, ids.get(file.path)!);
  return index;
}

const failureOf = (entry: ScannedFile, error: unknown): ImportFailure => {
  logger.error(`Importing ${entry.path} failed:`, error);
  return { path: entry.path, message: error instanceof Error ? error.message : "failed" };
};

/** A file read, translated and with its pictures stored: all that is left is to write it. */
interface PreparedFile {
  entry: ScannedFile;
  pageId: string;
  title: string;
  fields: PageFields;
  blockNodes: JSONContent[];
  stored: StoredBytes[];
  /** Pictures that couldn't be stored. */
  missing: number;
}

async function prepareFile(
  entry: ScannedFile,
  pageId: string,
  title: string,
  links: VaultLinks,
  assets: AssetIndex,
  mapping: ImportMapping,
  batch: ImportBatch,
): Promise<PreparedFile> {
  const normalized = normalizeLogseqMarkdown(await entry.file.text(), links);
  const fields = resolvePageFields(entry, normalized.properties, mapping, batch);

  // Properties stay where they stood, above everything else. Tags that are links go last: a card shows a note's first line.
  const write = (line: string) => readLogseqLine(line, links);
  const tagLinks = write(fields.links.map((label) => `[[${label}]]`).join(" "));

  // Ids first: a picture's file is stored against the block that owns it.
  const blockNodes = stampBlockIds(logseqToBlockNodes([...fields.lines.map(write), normalized.body, tagLinks].filter(Boolean).join("\n\n")));

  const stored: StoredBytes[] = [];
  const missing = await storeImages(blockNodes, entry.path, assets, stored, mapping.downloadRemoteImages);
  if (fields.banner) {
    const banner = await storeImage(fields.banner, { pageId }, entry.path, assets, mapping.downloadRemoteImages, BANNER_MAX_WIDTH);
    // A banner the vault no longer holds leaves the page without one.
    if (banner) {
      stored.push(banner);
      fields.properties.banner = banner.id;
      if (fields.bannerAlign !== undefined) fields.properties.bannerAlign = fields.bannerAlign;
    }
  }
  return { entry, pageId, title, fields, blockNodes, stored, missing };
}

async function writeGroup(files: readonly PreparedFile[], batch: ImportBatch): Promise<{ landed: PreparedFile[]; failures: ImportFailure[] }> {
  if (files.length === 0) return { landed: [], failures: [] };
  try {
    const userId = await getCurrentUserId();
    await db.writeTransaction(async (tx) => {
      for (const file of files) await writeFile(file, userId, batch, tx);
    });
    return { landed: [...files], failures: [] };
  } catch (error) {
    if (files.length === 1) {
      // Bytes nothing will ever refer to.
      await Promise.all(files[0].stored.map((bytes) => discardStoredBytes(bytes).catch(() => {})));
      return { landed: [], failures: [failureOf(files[0].entry, error)] };
    }
    const landed: PreparedFile[] = [];
    const failures: ImportFailure[] = [];
    for (const file of files) {
      const alone = await writeGroup([file], batch);
      landed.push(...alone.landed);
      failures.push(...alone.failures);
    }
    return { landed, failures };
  }
}

/**
 * A page, its blocks and all that hangs on them, in the order they upload: the
 * server refuses a row whose owner it doesn't have yet.
 *
 * A journal file goes into its day, under anything already written there. The page
 * remembers which lines came from the import, so an undo takes out only those.
 */
async function writeFile({ entry, pageId, title, fields, blockNodes, stored }: PreparedFile, userId: string, batch: ImportBatch, tx: DbContext): Promise<void> {
  const now = new Date().toISOString();
  const { writes } = diffBlocks(decomposeDoc({ type: "doc", content: blockNodes }), new Map());
  const rows = writes.flatMap((write) => (write.op === "insert" ? [write.row] : []));

  let properties = fields.properties;
  let exists = false;
  if (entry.day) {
    const [page] = await tx.getAll<{ properties: string | null }>("SELECT properties FROM pages WHERE id = ?", [pageId]);
    const before = JSON.parse(page?.properties ?? "{}") as Record<string, JsonValue>;
    // The same day can come from two files, `2026_12_30.md` and `2026-12-30.md`.
    const again = before.importedBatch === batch.id;
    exists = Boolean(page);
    properties = {
      ...before,
      kind: "journal",
      key: entry.day,
      importedFrom: entry.path,
      importedAt: batch.at,
      importedBatch: batch.id,
      importedBlocks: [...(again ? (before.importedBlocks as string[]) : []), ...rows.map((row) => row.blockId)],
      importedBlocksAt: now,
      importedNew: again ? before.importedNew : !page,
    };
  }

  if (exists) {
    await tx.execute("UPDATE pages SET properties = ?, updated_at = ? WHERE id = ?", [JSON.stringify(properties), now, pageId]);
  } else {
    await tx.execute("INSERT INTO pages (id, user_id, title, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)", [
      pageId,
      userId,
      entry.day ? journalPageTitle(parseISO(entry.day)) : title,
      JSON.stringify(properties),
      fields.createdAt ?? (entry.day ? now : new Date(Math.min(entry.file.lastModified || Infinity, Date.now())).toISOString()),
      now,
    ]);
  }

  const roots = exists ? await tx.getAll<{ sort_rank: string | null }>("SELECT sort_rank FROM blocks WHERE page_id = ? AND parent_block_id IS NULL", [pageId]) : [];
  let rank = roots.length > 0 ? getNextRank(roots.map((root) => root.sort_rank)) : null;
  const blocks = rows.map(({ blockId, parentId, type, content, sortRank }) => {
    if (!rank || parentId !== null) return { blockId, parentId, type, content, sortRank };
    const mine = rank;
    rank = getNextRank([mine]);
    return { blockId, parentId, type, content, sortRank: mine };
  });
  // In one statement: each one is a trip to the database's worker, and a long note has hundreds.
  await tx.execute(
    `INSERT INTO blocks (id, user_id, page_id, parent_block_id, type, content, sort_rank, updated_at)
     SELECT json_extract(value, '$.blockId'), ?, ?, json_extract(value, '$.parentId'), json_extract(value, '$.type'),
            json_extract(value, '$.content'), json_extract(value, '$.sortRank'), ?
     FROM json_each(?)`,
    [userId, pageId, now, JSON.stringify(blocks)],
  );
  for (const { blockId, content } of blocks) {
    if (!content.includes(ENTITY_REF_NODE_TYPE) && !content.includes(DATE_TOKEN_NODE_TYPE)) continue;
    await reconcileNoteBlockEdges(blockId, JSON.parse(content) as JsonValue, tx, NO_TITLES);
  }

  if (fields.tagIds.length > 0) await setEntityTags(pageId, "note", fields.tagIds, tx);
  for (const bytes of stored) await insertAttachmentRow(bytes, tx);
}

/** Links to notes that never came say their name again, as a link to no note does. */
async function unlinkLost(pageIds: readonly string[], lost: ReadonlySet<string>): Promise<void> {
  for (let offset = 0; offset < pageIds.length; offset += UNLINK_BATCH) {
    const some = pageIds.slice(offset, offset + UNLINK_BATCH);
    await db.writeTransaction(async (tx) => {
      const blocks = await tx.getAll<{ id: string; content: string }>(
        `SELECT id, content FROM blocks WHERE page_id IN (${some.map(() => "?").join(", ")}) AND content LIKE '%${ENTITY_REF_NODE_TYPE}%'`,
        some,
      );
      for (const { id, content } of blocks) {
        const node = unlinkNode(JSON.parse(content) as JSONContent, lost);
        const next = JSON.stringify(node);
        if (next === content) continue;
        await tx.execute("UPDATE blocks SET content = ? WHERE id = ?", [next, id]);
        await reconcileNoteBlockEdges(id, node as JsonValue, tx, NO_TITLES);
      }
    });
    await yieldToUI();
  }
}

function unlinkNode(node: JSONContent, lost: ReadonlySet<string>): JSONContent {
  if (node.type === ENTITY_REF_NODE_TYPE && lost.has(String(node.attrs?.id))) return { type: "text", text: `[[${node.attrs?.label}]]` };
  return node.content ? { ...node, content: node.content.map((child) => unlinkNode(child, lost)) } : node;
}

// --- Properties → page fields ------------------------------------------------

interface PageFields {
  properties: Record<string, JsonValue>;
  tagIds: string[];
  /** Tags that are also links to their page. */
  links: string[];
  /** Properties written in the note, as `**key:** value`. */
  lines: string[];
  /** The raw `banner::` reference, resolved to a file once the page id exists. */
  banner: string | null;
  /** `banner-align::` as a vertical percent, when the vault set one. */
  bannerAlign?: number;
  createdAt?: string;
}

function resolvePageFields(
  entry: ScannedFile,
  properties: ReadonlyArray<{ key: string; value: string }>,
  mapping: ImportMapping,
  batch: ImportBatch,
): PageFields {
  const custom: Record<string, JsonValue> = {};
  const leftovers: Record<string, JsonValue> = {};
  const tagIds = new Set<string>();
  const links: string[] = [];
  const fields: PageFields = { properties: {}, tagIds: [], links, lines: [], banner: null };

  // A day has no properties of its own, so what its file says is written out.
  if (entry.day) {
    fields.lines = properties.filter(({ key, value }) => value && !isInternalKey(key) && builtinFieldFor(key) !== "created").map(lineFor);
    return fields;
  }

  const applyTagValue = (label: string) => {
    const decision = mapping.tags.get(normalizeTitleKey(label));
    if (!decision) return;
    if (decision.tag && "existingId" in decision.tag) tagIds.add(decision.tag.existingId);
    if (decision.tag && "createName" in decision.tag) {
      const id = mapping.tagIds.get(decision.tag.createName.trim().toLowerCase());
      if (id) tagIds.add(id);
    }
    // `tags:: [[Travel]]` and `#travel` on one page are one link.
    if (decision.link && !links.some((link) => normalizeTitleKey(link) === normalizeTitleKey(label))) links.push(label);
  };

  for (const { key, value } of properties) {
    const keyId = propertyKeyId(key);
    const action = mapping.properties.get(keyId) ?? { kind: "ignore" as const };

    if (action.kind === "ignore") {
      leftovers[key] = value;
      continue;
    }
    if (action.kind === "text") {
      if (value) fields.lines.push(lineFor({ key, value }));
      continue;
    }

    if (action.kind === "builtin") {
      switch (action.field) {
        case "title":
          // Settled for all files at once, before the first was written.
          break;
        case "tags":
          for (const label of splitPropertyList(value)) applyTagValue(label);
          break;
        case "emoji":
          fields.properties.emoji = value.trim();
          break;
        case "favorite":
          fields.properties.favorite = /^(true|yes)$/i.test(value.trim());
          break;
        case "created":
          fields.createdAt = isoOrUndefined(value);
          break;
        case "banner":
          fields.banner = value.trim();
          break;
        case "bannerAlign": {
          const align = bannerAlignPercent(value);
          if (align !== null) fields.bannerAlign = align;
          break;
        }
      }
      continue;
    }

    const definitionId =
      action.kind === "existing" ? action.definitionId : mapping.definitionIds.get(action.name.trim().toLowerCase());
    if (!definitionId) {
      leftovers[key] = value;
      continue;
    }
    // Its own type, either way: a date read as text stores an unparseable string
    // and the properties panel can't render it.
    const resolved = propertyValueFor(action.type, value);
    if (resolved !== null) custom[definitionId] = resolved as JsonValue;
  }

  // Inline hashtags only count when the mapping opted them in.
  for (const hashtag of entry.hashtags) applyTagValue(hashtag);

  if (mapping.tagFolders) {
    const folder = folderNameOf(entry.path);
    // Through the same naming as any created tag, and looked up under it.
    const id = folder ? mapping.tagIds.get(tagNameFor(folder).toLowerCase()) : undefined;
    if (id) tagIds.add(id);
  }

  if (Object.keys(custom).length > 0) fields.properties.custom = custom;
  if (Object.keys(leftovers).length > 0) fields.properties.importedFrontmatter = leftovers;
  fields.properties.importedFrom = entry.path;
  fields.properties.importedAt = batch.at;
  fields.properties.importedBatch = batch.id;
  fields.tagIds = [...tagIds];

  return fields;
}

const lineFor = ({ key, value }: { key: string; value: string }) => `**${key}:** ${value}`;

function isoOrUndefined(value: string): string | undefined {
  // Logseq writes `created-at::` in milliseconds.
  if (/^\d{12,13}$/.test(value.trim())) return new Date(Number(value)).toISOString();
  const parsed = Date.parse(value.replace(/[[\]]/g, "").replace(/(\d{1,2})(st|nd|rd|th)\b/gi, "$1"));
  return Number.isNaN(parsed) ? undefined : new Date(parsed).toISOString();
}

/** `pages/Books/Sapiens.md` → `Books`; nothing for a page at the vault root. */
export function folderNameOf(path: string): string | null {
  const segments = path.split("/").slice(0, -1);
  const last = segments[segments.length - 1];
  return last && !/^(?:pages|journals)$/i.test(last) ? last : null;
}

// --- Pictures ----------------------------------------------------------------

/**
 * Stores each picture against the block that owns it and points the node at its id.
 * Returns how many the vault names but doesn't hold: those say so in the note.
 *
 * One that couldn't be downloaded keeps its address, which the editor tries again
 * when the note is opened.
 */
async function storeImages(blockNodes: readonly JSONContent[], fromPath: string, assets: AssetIndex, stored: StoredBytes[], downloadRemote: boolean): Promise<number> {
  let missing = 0;
  for (const { node, blockId } of collectImageNodes(blockNodes)) {
    const src = imageSrcOf(node);
    if (!src || !blockId || node.attrs?.attachmentId) continue;
    const image = await storeImage(src, { blockId }, fromPath, assets, downloadRemote);
    if (image) {
      stored.push(image);
      // A web address stays, so an export still says where it came from. A path means nothing here.
      node.attrs = { ...node.attrs, attachmentId: image.id, src: isExternalRef(src) ? src : null };
    } else if (!isExternalRef(src)) {
      missing += 1;
      const name = String(node.attrs?.alt || src.split("/").pop());
      node.type = "paragraph";
      delete node.attrs;
      node.content = [{ type: "text", text: `Missing picture: ${name}` }];
    }
  }
  return missing;
}

/** Null when the picture isn't in the vault, won't download, or is of a kind or size Dash can't keep. */
async function storeImage(ref: string, target: AttachTarget, fromPath: string, assets: AssetIndex, downloadRemote: boolean, maxWidth?: number): Promise<StoredBytes | null> {
  const store = async (found: Blob, name: string) => {
    const { blob, ...details } = maxWidth ? await boundedImage(found, name, maxWidth) : { blob: found, fileName: name, mimeType: found.type };
    return storeFileBytes(blob, target, details);
  };
  try {
    if (isExternalRef(ref)) {
      if (!downloadRemote || !/^https?:\/\//i.test(ref)) return null;
      const blob = await fetchRemoteImage(ref);
      return blob ? await store(blob, imageFileNameFromUrl(ref)) : null;
    }
    const file = resolveAssetRef(ref, fromPath, assets);
    return file ? await store(file, file.name) : null;
  } catch (error) {
    logger.warn(`Couldn't store ${ref}:`, error);
    return null;
  }
}
