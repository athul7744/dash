import { Readability } from "@mozilla/readability";

import type { Article, ArticlePart, ArticleRun } from "@/lib/bookmarks/article";

/**
 * Finds the article in a web page and reduces it to plain parts: headings, text, lists,
 * quotes, code and pictures. None of the page's own HTML is kept, so nothing in it can
 * run or restyle Dash when the article is shown.
 */

/** Fewer words than this is a menu, a sign-in page or a cookie notice. */
const MIN_WORDS = 60;
/** About 60,000 words: a long book chapter fits, and a runaway page doesn't fill the sync. */
const MAX_CHARS = 400_000;
/** Smaller pictures are icons, spacers and trackers. */
const MIN_PICTURE_PX = 48;

type Look = Omit<ArticleRun, "text">;
interface Place {
  kind: "text" | "heading" | "quote" | "caption" | "item";
  depth: number;
  marker?: string;
}

const HEADING = /^H[1-6]$/;
/** Elements that sit within a line; every other one starts a line of its own. */
const INLINE = new Set("A ABBR B BDI BDO CITE CODE DATA DEL DFN EM FONT I INS KBD LABEL MARK Q S SAMP SMALL SPAN STRONG SUB SUP TIME TT U VAR WBR".split(" "));
const SKIP = new Set("SCRIPT STYLE NOSCRIPT TEMPLATE IFRAME OBJECT EMBED VIDEO AUDIO SVG CANVAS FORM BUTTON INPUT SELECT TEXTAREA".split(" "));

function webAddress(raw: string | null, base: string): string | undefined {
  try {
    const url = new URL(raw ?? "", base);
    return raw && /^https?:$/.test(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** Null when the page has no article worth keeping. */
export function extractArticle(html: string, url: string): Article | null {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const base = webAddress(doc.querySelector("base[href]")?.getAttribute("href") ?? null, url) ?? url;
  // Readability makes addresses whole from the document's base, which is Dash's own here.
  doc.querySelectorAll("base").forEach((element) => element.remove());
  doc.head.prepend(Object.assign(doc.createElement("base"), { href: base }));
  const found = new Readability<Node>(doc, { serializer: (node) => node }).parse();
  if (!found?.content) return null;

  const parts: ArticlePart[] = [];
  let runs: ArticleRun[] = [];
  let chars = 0;

  const endLine = ({ kind, depth, marker }: Place) => {
    const line = runs;
    runs = [];
    // Spaces that only separated the page's tags.
    if (line.length) {
      line[0].text = line[0].text.trimStart();
      line[line.length - 1].text = line[line.length - 1].text.trimEnd();
    }
    const kept = line.filter((run) => run.text);
    if (!kept.some((run) => run.text.trim())) return false;
    parts.push(kind === "item" ? { kind, runs: kept, depth, ...(marker && { marker }) } : { kind, runs: kept });
    return true;
  };

  const add = (text: string, look: Look) => {
    const last = runs[runs.length - 1];
    // One space between words, whatever the page's source had.
    const spaced = text.replace(/[\s\u00a0]+/g, " ");
    const next = !last || /\s$/.test(last.text) ? spaced.trimStart() : spaced;
    if (!next) return;
    chars += next.length;
    if (last && last.href === look.href && last.bold === look.bold && last.italic === look.italic && last.code === look.code) last.text += next;
    else runs.push({ text: next, ...look });
  };

  const walk = (parent: Node, look: Look, place: Place) => {
    let number = 0;
    for (const node of parent.childNodes) {
      if (chars > MAX_CHARS) return;
      if (node.nodeType === 3) {
        add(node.nodeValue ?? "", look);
        continue;
      }
      if (node.nodeType !== 1) continue;
      const element = node as Element;
      const tag = element.tagName.toUpperCase();
      if (SKIP.has(tag)) continue;

      if (tag === "BR") {
        if (runs.length) runs[runs.length - 1].text = `${runs[runs.length - 1].text.trimEnd()}\n`;
      } else if (tag === "IMG") {
        const src = webAddress(element.getAttribute("src"), base);
        const width = Number(element.getAttribute("width") ?? Infinity);
        if (!src || width < MIN_PICTURE_PX) continue;
        endLine(place);
        parts.push({ kind: "picture", src, alt: element.getAttribute("alt")?.trim() ?? "" });
      } else if (tag === "PRE") {
        endLine(place);
        const text = (element.textContent ?? "").replace(/^\n|\s+$/g, "");
        chars += text.length;
        if (text) parts.push({ kind: "code", runs: [{ text }] });
      } else if (INLINE.has(tag)) {
        const href = tag === "A" && !element.getAttribute("href")?.startsWith("#") ? webAddress(element.getAttribute("href"), base) : undefined;
        walk(element, {
          ...look,
          ...((tag === "B" || tag === "STRONG") && place.kind !== "heading" && { bold: true as const }),
          ...((tag === "I" || tag === "EM" || tag === "CITE") && { italic: true as const }),
          ...((tag === "CODE" || tag === "KBD" || tag === "SAMP" || tag === "TT") && { code: true as const }),
          ...(href && { href }),
        }, place);
      } else {
        // What came before in this place has its line; the marker belongs to the first one only.
        if (endLine(place)) place = { ...place, marker: undefined };
        const inside: Place = HEADING.test(tag)
          ? { kind: "heading", depth: 0 }
          : tag === "BLOCKQUOTE"
            ? { kind: "quote", depth: 0 }
            : tag === "FIGCAPTION"
              ? { kind: "caption", depth: 0 }
              : tag === "LI"
                ? { kind: "item", depth: place.depth, marker: parent.nodeName.toUpperCase() === "OL" ? `${++number}.` : undefined }
                : tag === "UL" || tag === "OL"
                  ? { kind: "text", depth: place.kind === "item" ? place.depth + 1 : 0 }
                  : place;
        const before = parts.length;
        walk(element, look, inside);
        endLine(inside);
        if (inside === place && parts.length > before) place = { ...place, marker: undefined };
        // A table's cells follow each other on its row's line.
        if (tag === "TD" || tag === "TH") joinCell(parts, before, element.previousElementSibling !== null);
      }
    }
  };
  const root: Place = { kind: "text", depth: 0 };
  walk(found.content, {}, root);
  endLine(root);

  const words = parts.reduce((sum, part) => sum + ("runs" in part ? part.runs.map((run) => run.text).join("").split(/\s+/).filter(Boolean).length : 0), 0);
  if (words < MIN_WORDS) return null;
  return { parts, byline: (found.byline ?? "").replace(/\s+/g, " ").trim().slice(0, 120), words };
}

/** Puts a cell's text after the cell before it, when both are plain text. */
function joinCell(parts: ArticlePart[], from: number, follows: boolean) {
  const [before, cell] = [parts[from - 1], parts[from]];
  if (!follows || parts.length !== from + 1 || before?.kind !== "text" || cell.kind !== "text") return;
  before.runs.push({ text: " | " }, ...cell.runs);
  parts.pop();
}
