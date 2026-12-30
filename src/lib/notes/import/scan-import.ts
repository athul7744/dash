/**
 * The dry run behind the import.
 *
 * Every file is read and parsed before anything is shown, so what the dialog says
 * about a file is a fact, not a guess from its name. Only the counts are kept: a
 * big vault's parsed documents would fill the memory, and parsing again is cheap.
 */

import type { JSONContent } from "@tiptap/core";

import { yieldToUI } from "@/lib/shared/utils";

import { buildAssetIndex, collectImageNodes, imageSrcOf, isExternalRef, relativePathOf, resolveAssetRef, type AssetIndex } from "./asset-index";
import { logseqToBlockNodes } from "./logseq-blocks";
import { normalizeLogseqMarkdown, readDayFormat, type LogseqNote, type VaultBlock } from "./logseq-normalize";
import { propertyKeyId, titleFromProperties } from "./page-properties";
import { isMarkdownFile } from "./pick-markdown-files";
import { titleFromVaultPath } from "./title-allocator";

/** How long the scan may hold the page before letting it draw. */
const HOLD_MS = 40;

export type ScanStatus =
  | "ready"
  /** Imported before, from the same path. */
  | "already"
  /** Nothing in it. Logseq makes such a file for every day it is opened. */
  | "empty"
  /** An Org file, which Dash can't read. */
  | "org"
  | "failed";

/** What a page's `banner::` points at. */
export type BannerScan = "local" | "remote" | "missing" | null;

export interface ScannedFile {
  file: File;
  /** Vault-relative path, e.g. `pages/Books/Sapiens.md`. */
  path: string;
  /** The title it would get, before collision handling. */
  title: string;
  /** The day a journal file is for, as `2026-12-30`. It goes into that day's journal, not a note. */
  day: string | null;
  status: ScanStatus;
  notes: LogseqNote[];
  blockCount: number;
  tasks: number;
  /** Pictures at a web address. */
  remoteImages: number;
  /** Pictures found in the picked folder. */
  localImages: number;
  /** Pictures that were not. */
  missingImages: number;
  banner: BannerScan;
  properties: Array<{ key: string; value: string }>;
  hashtags: string[];
  /** Chosen at first. */
  selected: boolean;
}

export interface VaultScan {
  files: ScannedFile[];
  /** Every picked file by path, so pictures can be found later. */
  assets: AssetIndex;
  /** Lines other notes point at, by id. */
  blocks: Map<string, VaultBlock>;
  dayFormat?: string;
}

export interface ScanContext {
  /** Source paths already imported, from `properties.importedFrom`. */
  alreadyImported: ReadonlySet<string>;
  /** Whether the note made from a file is still here. One locked since keeps its source path encrypted. */
  isHere?: (path: string) => boolean;
}

/** `2022_12_28.md`, with underscores, dashes or nothing between. */
function dayOfPath(path: string): string | null {
  const match = /(?:^|\/)(\d{4})([_-]?)(\d{2})\2(\d{2})\.(?:md|markdown|org)$/i.exec(path);
  if (!match) return null;
  const [, year, , month, day] = match;
  const date = new Date(+year, +month - 1, +day);
  return date.getMonth() === +month - 1 && date.getDate() === +day ? `${year}-${month}-${day}` : null;
}

/** Logseq's own folder holds old copies and deleted pages, and a dot folder belongs to some other program. */
const isHidden = (path: string) => /(?:^|\/)(?:logseq\/(?!pages\/|journals\/|assets\/)|\.|__MACOSX\/)/.test(path);

export async function scanVaultFiles(
  picked: readonly File[],
  context: ScanContext,
  onProgress?: (done: number, total: number) => void,
): Promise<VaultScan> {
  const files = picked.filter((file) => !isHidden(relativePathOf(file)));
  const config = picked.find((file) => /(?:^|\/)logseq\/config\.edn$/.test(relativePathOf(file)));
  const dayFormat = config ? readDayFormat(await config.text().catch(() => "")) : undefined;

  const assets = buildAssetIndex(files);
  const blocks = new Map<string, VaultBlock>();
  const refsOf = new Map<ScannedFile, string[]>();
  // A file picked on its own has no folder, so its name is all there is to know it by.
  const importedNames = new Set([...context.alreadyImported].map((path) => path.split("/").pop() ?? path));
  const wasImported = (path: string) =>
    context.alreadyImported.has(path) || context.isHere?.(path) || (path.includes("/") ? context.alreadyImported.has(path.split("/").pop() ?? path) : importedNames.has(path));

  const scanned: ScannedFile[] = [];
  let since = performance.now();
  for (const [index, file] of files.entries()) {
    const entry = await scanOne(file, assets, blocks, refsOf);
    if (entry) {
      if (entry.status === "ready" && wasImported(entry.path)) entry.status = "already";
      entry.selected = entry.status === "ready";
      scanned.push(entry);
    }
    if (performance.now() - since < HOLD_MS && index + 1 < files.length) continue;
    onProgress?.(index + 1, files.length);
    await yieldToUI();
    since = performance.now();
  }

  for (const [entry, refs] of refsOf) {
    const lost = refs.filter((id) => !blocks.has(id)).length;
    if (lost > 0) entry.notes.push({ kind: "blockRef", count: lost });
  }
  // "Page 2" before "Page 10".
  const { compare } = new Intl.Collator(undefined, { numeric: true });
  scanned.sort((a, b) => compare(a.path, b.path));
  return { files: scanned, assets, blocks, dayFormat };
}

/** Null for a file that isn't a note, like a picture. */
async function scanOne(
  file: File,
  assets: AssetIndex,
  blocks: Map<string, VaultBlock>,
  refsOf: Map<ScannedFile, string[]>,
): Promise<ScannedFile | null> {
  const path = relativePathOf(file);
  const isOrg = /\.org$/i.test(path);
  if (!isMarkdownFile(file) && !isOrg) return null;

  const day = dayOfPath(path);
  const entry: ScannedFile = {
    file,
    path,
    title: day ?? titleFromVaultPath(path),
    day,
    status: isOrg ? "org" : "ready",
    notes: [],
    blockCount: 0,
    tasks: 0,
    remoteImages: 0,
    localImages: 0,
    missingImages: 0,
    banner: null,
    properties: [],
    hashtags: [],
    selected: false,
  };
  if (isOrg) return entry;

  try {
    const { body, properties, notes, hashtags, tasks, blockTexts, blockRefs } = normalizeLogseqMarkdown(await file.text());
    const nodes = logseqToBlockNodes(body);
    Object.assign(entry, { properties, notes, hashtags, tasks, blockCount: nodes.length });

    const page = day ?? (titleFromProperties(properties) || entry.title);
    for (const [id, text] of blockTexts) blocks.set(id, { text, page });
    if (blockRefs.length > 0) refsOf.set(entry, blockRefs);

    for (const { node } of collectImageNodes(nodes)) {
      const src = imageSrcOf(node);
      if (/^https?:\/\//i.test(src)) entry.remoteImages += 1;
      else if (resolveAssetRef(src, path, assets)) entry.localImages += 1;
      else if (src && !isExternalRef(src)) entry.missingImages += 1;
    }
    if (!day) entry.banner = scanBanner(properties, path, assets);
    if (properties.length === 0 && nodes.every(isBlank)) entry.status = "empty";
  } catch {
    entry.status = "failed";
  }
  return entry;
}

/** A line with no words and nothing else in it. */
function isBlank(node: JSONContent): boolean {
  if (node.text !== undefined) return node.text.trim() === "";
  return ["block", "paragraph", "heading", "hardBreak"].includes(node.type ?? "") && (node.content ?? []).every(isBlank);
}

function scanBanner(properties: ReadonlyArray<{ key: string; value: string }>, path: string, assets: AssetIndex): BannerScan {
  const ref = properties.find((property) => propertyKeyId(property.key) === "banner")?.value.trim();
  if (!ref) return null;
  if (isExternalRef(ref)) return /^https?:\/\//i.test(ref) ? "remote" : "missing";
  return resolveAssetRef(ref, path, assets) ? "local" : "missing";
}
