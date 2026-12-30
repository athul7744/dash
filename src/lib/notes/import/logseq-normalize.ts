/**
 * Logseq markdown → plain markdown.
 *
 * Logseq is an outliner, the same shape as this editor, and the markdown parser
 * already turns its bullets into nested blocks. So this only rewrites what Logseq
 * adds on top. What Dash has nothing for stays as text and is counted, so the
 * import can say so.
 */

import { format, isValid, parse } from "date-fns";

import { formatRefToken } from "@/lib/links/tokens";
import { formatDateToken } from "@/lib/notes/date-tokens";

import { builtinFieldFor, isInternalKey, splitPropertyList } from "./page-properties";
import { titleFromVaultPath } from "./title-allocator";

/** Something Dash can't do, kept as text. */
export type LogseqNoteKind = "query" | "macro" | "blockRef" | "file";

export interface LogseqNote {
  kind: LogseqNoteKind;
  count: number;
}

/** A line other notes can point at with `((id))`. */
export interface VaultBlock {
  text: string;
  /** The title of the note it is in. */
  page: string;
}

/** What the rest of the vault holds, for turning links into real ones. */
export interface VaultLinks {
  pageId: (title: string) => string | undefined;
  block: (id: string) => VaultBlock | undefined;
  /** How this vault writes a day, from its config. */
  dayFormat?: string;
  /** The note being read, whose own lines need no link back to it. */
  page: string;
}

export interface NormalizedLogseqFile {
  /** Markdown ready for `logseqToBlockNodes`. */
  body: string;
  /** Page properties from the top of the file, in order. */
  properties: Array<{ key: string; value: string }>;
  /** What stays as text, most frequent first. */
  notes: LogseqNote[];
  /** Distinct `#tag` names in the body. */
  hashtags: string[];
  /** Lines with an `id::`, by that id. */
  blockTexts: Map<string, string>;
  /** Every `((id))` used. */
  blockRefs: string[];
  tasks: number;
}

/** Mark a code span as math: markdown leaves a code span alone, and would eat `\\` and `_` in a formula. */
export const MATH_INLINE = "\uE000";
export const MATH_BLOCK = "\uE001";

const PROPERTY_LINE = /^([\p{L}\p{N}][\p{L}\p{N}_./-]*)::(?:[ \t]+(.*)|[ \t]*)$/u;
const BULLET = /^([ \t]*)-(?:[ \t]+(.*))?$/;
const FENCE = /^(`{3,}|~{3,})/;
const DRAWER = /^:[A-Z]+:$/;
const PLANNED = /\b(SCHEDULED|DEADLINE):[ \t]*<(\d{4})-(\d{2})-(\d{2})([^>]*)>/g;
const ORG_BEGIN = /^#\+BEGIN_(\w+)[ \t]*(\S*)/i;
const ORG_END = /^#\+END_/i;
const ORG_CODE = new Set(["src", "example", "export", "query", "comment"]);
const ORG_CALLOUT: Record<string, string> = { note: "NOTE", tip: "TIP", important: "IMPORTANT", pinned: "IMPORTANT", warning: "WARNING", caution: "WARNING" };

const TODO_DONE = ["DONE", "CANCELED", "CANCELLED"];
const TASK_MARKER = new RegExp(`^(?:#+[ \\t]+)?(TODO|DOING|NOW|LATER|WAITING|WAIT|IN-PROGRESS|${TODO_DONE.join("|")})[ \\t]+(\\S.*)$`);

const BLOCK_ID = "[0-9a-fA-F]{8}-[0-9a-fA-F-]{27}";
/** Code and math, which nothing below may touch. A `$` before a digit or after a space is money. */
const VERBATIM = /(`+[^`]*`+|\$\$[^$]+\$\$|\$(?=\S)[^$\n]*?\S\$(?!\d))/;
/** A link's target, which may hold one pair of brackets: `My map (1).png`. */
const TARGET = String.raw`\((<[^>]*>|(?:[^()]|\([^()]*\))*)\)`;
const IMAGE = new RegExp(String.raw`!\[([^\]]*)\]${TARGET}(?:\{[^}]*\})?`, "g");
const LINK = new RegExp(String.raw`(?<!!)\[([^[\]]*)\]${TARGET}`, "g");
const NOT_PICTURE = /\.(?:pdf|mp4|mov|webm|mkv|avi|mp3|m4a|wav|ogg|flac|docx?|xlsx?|pptx?|odt|zip|epub|txt|csv|edn|md|org)$/i;
const VIDEO_MACROS = new Set(["video", "youtube", "vimeo", "bilibili", "tweet", "twitter"]);

/** YAML between `---` lines at the top, as other apps and some Logseq pages write it. */
function splitFrontMatter(lines: string[]): { properties: Array<{ key: string; value: string }>; rest: string[] } | null {
  if (lines[0]?.trim() !== "---") return null;
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === "---");
  if (end < 0) return null;
  const properties: Array<{ key: string; value: string }> = [];
  for (const line of lines.slice(1, end)) {
    if (!line.trim()) continue;
    const item = /^[ \t]*-[ \t]+(.*)$/.exec(line);
    const last = properties.at(-1);
    if (item && last) {
      last.value = [last.value, unquote(item[1])].filter(Boolean).join(", ");
      continue;
    }
    const pair = /^([^\s:#-][^:]*):(?:[ \t]+(.*))?$/.exec(line);
    if (!pair) return null;
    const value = (pair[2] ?? "").trim();
    const list = /^\[(?!\[)(.*)\]$/.exec(value);
    properties.push({ key: pair[1].trim(), value: list ? list[1].split(",").map(unquote).join(", ") : unquote(value) });
  }
  return { properties, rest: lines.slice(end + 1) };
}

const unquote = (value: string) => value.trim().replace(/^(["'])(.*)\1$/, "$2");

/** The properties on the first lines. The same shape further down belongs to a block. */
function splitLeadingProperties(lines: string[]): { properties: Array<{ key: string; value: string }>; rest: string[] } {
  const properties: Array<{ key: string; value: string }> = [];
  const at = (index: number) => (lines[index] ?? "").replace(/^[ \t]*-[ \t]+/, "").trim();
  let index = 0;
  while (index < lines.length && lines[index].trim() === "") index += 1;
  for (; index < lines.length; index += 1) {
    if (at(index) === "") {
      if (PROPERTY_LINE.test(at(index + 1))) continue;
      index += 1;
      break;
    }
    const match = PROPERTY_LINE.exec(at(index));
    if (!match) break;
    properties.push({ key: match[1], value: (match[2] ?? "").trim() });
  }
  return { properties, rest: lines.slice(index) };
}

/** The day a page name means, or null. Logseq's own format first, then the usual two. */
function dayFromTitle(title: string, dayFormat?: string): Date | null {
  if (!/\d{4}/.test(title)) return null;
  for (const pattern of [dayFormat, "MMM do, yyyy", "yyyy-MM-dd"]) {
    if (!pattern) continue;
    const day = parse(title, pattern, new Date(2000, 0, 1));
    if (isValid(day) && day.getFullYear() >= 1000) return day;
  }
  return null;
}

/** Rewrites within a line, and what they found. */
class InlineReader {
  readonly counts = new Map<LogseqNoteKind, number>();
  readonly hashtags = new Set<string>();
  readonly blockRefs: string[] = [];
  /** Pictures taken out of the line: Dash shows one on a line of its own. */
  images: string[] = [];

  constructor(private readonly links?: VaultLinks) {}

  count(kind: LogseqNoteKind, by = 1) {
    if (by > 0) this.counts.set(kind, (this.counts.get(kind) ?? 0) + by);
  }

  read(line: string): string {
    return line
      .split(VERBATIM)
      .map((part, index) => {
        if (index % 2 === 0) return this.readText(part);
        return part.startsWith("$") ? this.math(part) : part;
      })
      .join("");
  }

  /** `$x$` or `$$x$$`, safe from the markdown parser. */
  math(source: string): string {
    if (!this.links || source.includes("`")) return source;
    const block = source.startsWith("$$");
    const latex = source.replace(/^\$+|\$+$/g, "").replace(/\s+/g, " ").trim();
    return latex ? `\`${block ? MATH_BLOCK : MATH_INLINE}${latex}\`` : source;
  }

  private readText(source: string): string {
    const { links } = this;
    let text = source
      // Dash shows no note inside another, so an embed becomes a link to it.
      .replace(new RegExp(String.raw`\{\{embed[ \t]+(\[\[[^\]]+\]\]|\(\(${BLOCK_ID}\)\))[ \t]*\}\}`, "g"), "$1")
      .replace(/!\[\[([^\]]+)\]\]/g, "![]($1)");

    text = text.replace(new RegExp(String.raw`\[([^[\]]*)\]\(\(\((${BLOCK_ID})\)\)\)`, "g"), (_all, label: string, id: string) => {
      this.blockRefs.push(id.toLowerCase());
      const page = links?.block(id.toLowerCase())?.page;
      const target = page === undefined ? undefined : links?.pageId(page);
      return target && page !== links?.page ? formatRefToken({ label, kind: "note", id: target }) : label;
    });
    // A line can quote a line that quotes another. Three deep is enough, and ends a loop.
    for (let depth = 0; depth < 3 && text.includes("(("); depth += 1) {
      text = text.replace(new RegExp(String.raw`\(\((${BLOCK_ID})\)\)`, "g"), (all, id: string) => {
        if (depth === 0) this.blockRefs.push(id.toLowerCase());
        const block = links?.block(id.toLowerCase());
        if (!block) return all;
        const from = block.page === links?.page ? "" : `[[${block.page}]]`;
        return !block.text ? from || block.page : from ? `${block.text} (${from})` : block.text;
      });
    }
    text = text.replace(/\[([^[\]]*)\]\(\[\[([^[\]]+)\]\]\)/g, (_all, label: string, title: string) => {
      const id = links?.pageId(title);
      return id ? formatRefToken({ label, kind: "note", id }) : `${label} ([[${title}]])`;
    });

    text = text.replace(IMAGE, (_all, alt: string, target: string) => {
      const src = target.trim().replace(/^<|>$/g, "").replace(/[ \t]+"[^"]*"$/, "");
      if (NOT_PICTURE.test(src)) return this.file(alt, src);
      this.images.push(`![${alt}](${/[\s()]/.test(src) ? `<${src}>` : src})`);
      return "";
    });
    text = text.replace(LINK, (all, label: string, target: string) => {
      const src = target.trim().replace(/^<|>$/g, "");
      // A link to another note's file. Notion adds its own id to the name, and cuts a long one short.
      const file = links && !/^[a-z]+:/i.test(src) ? /([^/]+?)(?:(?:%20| )[0-9a-f]{32})?\.(?:md|markdown)(?:#.*)?$/i.exec(src)?.[1] : undefined;
      if (file) {
        const id = links?.pageId(titleFromVaultPath(file)) ?? links?.pageId(label);
        return id ? formatRefToken({ label, kind: "note", id }) : label;
      }
      return /^(?:\.{0,2}\/|assets\/|file:)/i.test(src) ? this.file(label, src) : all;
    });

    text = text.replace(/\{\{([a-z][\w-]*)[ \t:]*([^{}]*)\}\}/gi, (all, rawName: string, rawValue: string) => {
      const name = rawName.toLowerCase();
      const value = rawValue.trim();
      if (name === "cloze") return value.split("\\\\")[0].trim();
      if (VIDEO_MACROS.has(name) && /^https?:\/\/\S+$/i.test(value)) return value;
      if (name === "youtube" && /^[\w-]+$/.test(value)) return `https://www.youtube.com/watch?v=${value}`;
      if (name !== "query") this.count("macro");
      return all;
    });
    this.count("query", text.split(/\{\{query\b/).length - 1);

    text = text.replace(/#\[\[([^[\]]+)\]\]/g, (_all, name: string) => {
      this.hashtags.add(name.trim());
      return `[[${name}]]`;
    });
    for (const [, , name] of text.matchAll(/(^|[\s(（,，、])#([\p{L}\p{N}_][\p{L}\p{M}\p{N}_/-]*)/gu)) {
      const tag = name.replace(/[-/]+$/, "");
      // Not an issue number, nor a color.
      if (!/^\d*$/.test(tag) && !/^(?=.*\d)(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(tag)) this.hashtags.add(tag);
    }

    if (!links) return text;
    return text.replace(/\[\[([^[\]|]+)\]\]/g, (all, title: string) => {
      const day = dayFromTitle(title.trim(), links.dayFormat);
      if (day) return formatDateToken(day);
      const id = links.pageId(title);
      return id ? formatRefToken({ label: title, kind: "note", id }) : all;
    });
  }

  /** A note holds no files but pictures, so the name is what stays. */
  private file(label: string, src: string): string {
    const name = label.trim() || (src.split("/").pop() ?? src);
    if (/^https?:/i.test(src)) return `[${name}](${src})`;
    this.count("file");
    return name;
  }
}

/** One line of text with its links made real, for the lines an import writes itself. */
export function readLogseqLine(line: string, links: VaultLinks): string {
  return new InlineReader(links).read(line);
}

/** `links` is for importing a whole vault; without it, links and formulas stay as written. */
export function normalizeLogseqMarkdown(text: string, links?: VaultLinks): NormalizedLogseqFile {
  const lines = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  const front = splitFrontMatter(lines);
  const leading = splitLeadingProperties(front?.rest ?? lines);
  const properties = [...(front?.properties ?? []), ...leading.properties];

  const inline = new InlineReader(links);
  const blockTexts = new Map<string, string>();
  const out: string[] = [];
  let tasks = 0;

  /** The bullet being read. `at` is its line in `out`, or -1 when text can't be added to it. */
  let item = { pad: "", at: -1, text: "", depth: 0 };
  let fence: { mark: string; depth: number } | null = null;
  let org: { code: boolean; quote: boolean; lead: string; pad: string } | null = null;
  let formula: { lead: string; lines: string[] } | null = null;
  let inDrawer = false;
  /** Numbered lists, by depth. `open` until the bullet says it is numbered. */
  const numbered = new Map<number, { count: number; open: boolean }>();

  const flushImages = () => {
    for (const image of inline.images) out.push("", item.pad + image);
    if (inline.images.length > 0) out.push("");
    inline.images = [];
  };

  /** Bullets can start indented under a plain heading, which in markdown makes them code. This much comes off. */
  let loose: string | null = null;

  for (const written of leading.rest) {
    if (!fence && !org) {
      const pad = BULLET.exec(written)?.[1];
      if (/^#{1,6} /.test(written)) loose = null;
      else if (pad !== undefined && !(loose !== null && pad.startsWith(loose))) loose = pad;
    }
    const raw = loose && written.startsWith(loose) ? written.slice(loose.length) : written;
    const bullet = BULLET.exec(raw);
    const depth = bullet?.[1].length ?? 0;

    if (fence) {
      const closes = raw.trim().startsWith(fence.mark) && /^(`+|~+)$/.test(raw.trim());
      // A fence nobody closed ends with its bullet.
      if (closes || !bullet || depth > fence.depth) {
        out.push(raw);
        if (closes) fence = null;
        continue;
      }
      fence = null;
    }
    if (inDrawer) {
      if (raw.trim() === ":END:") inDrawer = false;
      if (!bullet) continue;
      inDrawer = false;
    }
    if (org) {
      const ends = ORG_END.test(raw.trim());
      const line = raw.replace(new RegExp(`^[ \\t]{0,${org.pad.length}}`), "");
      if (ends) {
        if (org.lead) out.push(org.lead.trimEnd());
        if (org.code) out.push(`${org.pad}\`\`\``);
        // Or the next line would count as part of the quote.
        if (org.quote) out.push("");
        org = null;
      } else {
        out.push((org.lead || org.pad) + (org.quote ? "> " : "") + (org.code ? line : inline.read(line)));
        org.lead = "";
      }
      continue;
    }
    if (formula) {
      formula.lines.push(raw.trim());
      if (raw.includes("$$")) {
        out.push(formula.lead + inline.math(formula.lines.join(" ")), "");
        formula = null;
      }
      continue;
    }

    const content = bullet ? (bullet[2] ?? "").trimEnd() : raw.trim();
    if (bullet) {
      flushImages();
      item = { pad: `${bullet[1]}  `, at: out.length, text: content, depth };
      for (const level of numbered.keys()) if (level > depth) numbered.delete(level);
      const list = numbered.get(depth);
      numbered.set(depth, { count: list && !list.open ? list.count : 0, open: true });
    } else if (content === "") {
      flushImages();
      out.push(raw);
      continue;
    }
    const indent = /^[ \t]*/.exec(raw)?.[0] ?? "";
    const lead = bullet ? `${bullet[1]}- ` : indent;

    const fenceMark = FENCE.exec(content)?.[1];
    if (fenceMark) {
      fence = { mark: fenceMark, depth: bullet ? depth : item.pad ? item.depth : -1 };
      if (bullet) item = { ...item, at: -1, text: "" };
      out.push(raw);
      continue;
    }

    // What Logseq keeps for itself.
    if (DRAWER.test(content) || /^CLOCK: \[/.test(content)) {
      inDrawer = DRAWER.test(content) && content !== ":END:";
      if (bullet) item.at = -1;
      continue;
    }

    if (!bullet && item.at >= 0 && /^(?:SCHEDULED|DEADLINE):/.test(content)) {
      for (const [, kind, year, month, day, rest] of content.matchAll(PLANNED)) {
        const time = /\d{1,2}:\d{2}/.exec(rest)?.[0];
        const again = /\+(\d+)([hdwmy])/.exec(rest);
        const unit = again ? { h: "hour", d: "day", w: "week", m: "month", y: "year" }[again[2]] : "";
        out[item.at] += ` · ${kind === "DEADLINE" ? "Due" : "Scheduled"} ${formatDateToken(new Date(+year, +month - 1, +day))}${time ? ` ${time}` : ""}${
          again ? `, every ${again[1] === "1" ? unit : `${again[1]} ${unit}s`}` : ""
        }`;
      }
      continue;
    }

    const property = PROPERTY_LINE.exec(content);
    if (property) {
      const key = property[1].toLowerCase();
      const value = (property[2] ?? "").trim();
      const list = numbered.get(item.depth);
      if (key === "id") blockTexts.set(value.toLowerCase(), item.text);
      else if (key === "logseq.order-list-type" && list && item.at >= 0) {
        list.count += 1;
        list.open = false;
        if (!/^\s*- \[/.test(out[item.at])) out[item.at] = out[item.at].replace(/^(\s*- )/, `$1${list.count}. `);
      }
      const field = builtinFieldFor(key);
      if (field === "tags") for (const tag of splitPropertyList(value)) inline.hashtags.add(tag);
      const hidden = isInternalKey(key) || field === "created" || !value;
      if (!hidden) out.push(`${lead}${property[1]}: ${inline.read(value)}`);
      else if (bullet) item.at = -1;
      continue;
    }

    const begins = ORG_BEGIN.exec(content);
    if (begins) {
      const name = begins[1].toLowerCase();
      const pad = bullet ? item.pad : indent;
      const code = ORG_CODE.has(name);
      const callout = ORG_CALLOUT[name];
      if (name === "query") inline.count("query");
      if (bullet) item = { ...item, at: -1, text: "" };
      if (code) out.push(`${lead}\`\`\`${name === "src" ? begins[2] : ""}`);
      else if (callout) out.push(`${lead}> [!${callout}]`);
      org = { code, quote: Boolean(callout) || name === "quote" || name === "verse", lead: code || callout ? "" : lead, pad };
      continue;
    }

    if (links && content.startsWith("$$") && !content.slice(2).includes("$$")) {
      formula = { lead, lines: [content] };
      if (bullet) item.at = -1;
      continue;
    }

    const task = bullet ? TASK_MARKER.exec(content) : null;
    const gfmTask = bullet ? /^\[[ xX]\][ \t]/.test(content) : false;
    if (task || gfmTask) tasks += 1;
    if (task) item.text = task[2];
    else item.text = bullet ? content.replace(/^(?:#+|\[[ xX]\])[ \t]+/, "") : item.text;

    let line = inline.read(task ? task[2] : content);
    if (content.startsWith("|")) line = line.replace(/\[\[([^[\]|]*)\|note:/g, "[[$1\\|note:");
    if (inline.images.length > 0) line = line.replace(/[ \t]{2,}/g, " ").trim();
    if (bullet && inline.images.length > 0 && /^#*$/.test(line)) line = inline.images.shift() ?? "";
    if (task) {
      const text = line || "Picture";
      const called = task[1].startsWith("CANCEL") ? `~~${text}~~` : text;
      line = `[${TODO_DONE.includes(task[1]) ? "x" : " "}] ${called}`;
    }
    if (line || bullet) out.push(bullet && content === "" ? raw : inline.images.length === 0 && line === content ? raw : lead + line);
  }
  flushImages();
  if (org?.code) out.push(`${org.pad}\`\`\``);
  if (formula) out.push(formula.lead + formula.lines.join(" "));

  return {
    body: out.join("\n").replace(/^\n+|\s+$/g, ""),
    properties,
    notes: [...inline.counts].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count),
    hashtags: [...inline.hashtags],
    blockTexts,
    blockRefs: inline.blockRefs,
    tasks,
  };
}

/** The day format in Logseq's `config.edn`, when it has one that can be read. */
export function readDayFormat(config: string): string | undefined {
  const pattern = /^[^;\n]*:journal\/page-title-format\s+"([^"]+)"/m.exec(config)?.[1];
  if (!pattern) return undefined;
  try {
    format(new Date(), pattern);
    return pattern;
  } catch {
    return undefined;
  }
}
