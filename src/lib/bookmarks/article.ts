import { v5 as uuidv5 } from "uuid";

import { ensureSystemPage } from "@/lib/notes/notes";
import { SYSTEM_PAGE_NAMESPACE } from "@/lib/notes/system-pages";
import { db } from "@/lib/powersync/db";
import { getCurrentUserId } from "@/lib/shared/auth";
import { SQL_UTC_NOW_EXPRESSION } from "@/lib/shared/debounced-update";
import { eachAtOnce } from "@/lib/shared/each-at-once";
import { logger as log } from "@/lib/shared/logger";
import { fetchPageHtml } from "@/lib/web-fetch/client";

/**
 * The text of a bookmarked page, kept so it can be read offline and after the site is gone.
 *
 * One `type="article"` block per bookmark, on a system page of its own: it syncs like any
 * block, and no list of bookmarks has to carry it. Its id is made from the bookmark's, so
 * two devices saving the same page write the same row. `parent_block_id` is the bookmark.
 */
export const ARTICLES_KEY = "library";
export const ARTICLE_BLOCK_TYPE = "article";

/** A stretch of text with one look. */
export interface ArticleRun {
  text: string;
  bold?: true;
  italic?: true;
  code?: true;
  href?: string;
}

export type ArticlePart =
  | { kind: "text" | "heading" | "quote" | "caption" | "code"; runs: ArticleRun[] }
  /** `marker` is a numbered list's number; a bulleted one has none. `depth` starts at 0. */
  | { kind: "item"; runs: ArticleRun[]; depth: number; marker?: string }
  | { kind: "picture"; src: string; alt: string };

export interface Article {
  parts: ArticlePart[];
  byline: string;
  /** 0 when the page was read and had no article in it. */
  words: number;
}

export const articleId = (bookmarkId: string) => uuidv5(`article:${bookmarkId}`, SYSTEM_PAGE_NAMESPACE);

const WORDS_PER_MINUTE = 220;
export const readingMinutes = (words: number) => Math.max(1, Math.round(words / WORDS_PER_MINUTE));

/** Null for a row that can't be read. */
export function parseArticle(raw: string | null | undefined): Article | null {
  try {
    const parsed = JSON.parse(raw ?? "") as Partial<Article>;
    return { parts: Array.isArray(parsed.parts) ? parsed.parts : [], byline: parsed.byline ?? "", words: parsed.words ?? 0 };
  } catch {
    return null;
  }
}

/** The article's words, for search and for a short look at how it starts. */
export const articleText = (article: Article): string =>
  article.parts.flatMap((part) => ("runs" in part ? part.runs.map((run) => run.text).join("") : [])).join("\n");

/**
 * Fetches a bookmark's page and keeps its text. A page with no article in it is kept as
 * one with no words, so it isn't asked for again and again; text saved earlier is never
 * replaced by nothing. Gives the number of words found, or null when the page couldn't be
 * reached, which keeps nothing.
 */
export async function saveArticle(bookmarkId: string, url: string): Promise<number | null> {
  const page = await fetchPageHtml(url);
  if (!page) return null;
  const { extractArticle } = await import("@/lib/bookmarks/extract-article");
  const article = extractArticle(page.html, url) ?? { parts: [], byline: "", words: 0 };

  const pageId = await ensureSystemPage({ kind: "article", key: ARTICLES_KEY, title: "Articles", createStarterBlock: false });
  const userId = await getCurrentUserId();
  const id = articleId(bookmarkId);
  await db.writeTransaction(async (tx) => {
    // Deleted while its page was being fetched.
    if ((await tx.getAll("SELECT id FROM blocks WHERE id = ?", [bookmarkId])).length === 0) return;
    const held = await tx.getAll("SELECT id FROM blocks WHERE id = ?", [id]);
    if (held.length === 0) {
      await tx.execute(
        `INSERT INTO blocks (id, user_id, page_id, parent_block_id, type, content, sort_rank, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, '', ${SQL_UTC_NOW_EXPRESSION})`,
        [id, userId, pageId, bookmarkId, ARTICLE_BLOCK_TYPE, JSON.stringify(article)],
      );
    } else if (article.words > 0) {
      await tx.execute(`UPDATE blocks SET content = ?, updated_at = ${SQL_UTC_NOW_EXPRESSION} WHERE id = ?`, [JSON.stringify(article), id]);
    }
    // The search index reads the text with its bookmark, once the bookmark has changed.
    await tx.execute(`UPDATE blocks SET updated_at = ${SQL_UTC_NOW_EXPRESSION} WHERE id = ?`, [bookmarkId]);
  });
  return article.words;
}

// --- Saving many ---

/** Pages fetched at once. Each is a request to another site, and then a page to take apart. */
const PAGES_AT_ONCE = 3;

export interface SavingProgress {
  done: number;
  total: number;
}

let progress: SavingProgress | null = null;
let stopped = false;
const listeners = new Set<() => void>();
function report(next: SavingProgress | null) {
  progress = next;
  listeners.forEach((listener) => listener());
}

/** A store, so the run goes on, and still shows, after leaving the page that began it. */
export const savingArticles = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  current: () => progress,
  stop() {
    stopped = true;
  },
};

/** Saves the text of each. Returns how many couldn't be reached. One run at a time. */
export async function saveArticles(bookmarks: readonly { id: string; url: string }[]): Promise<number> {
  if (progress) return 0;
  stopped = false;
  let failed = 0;
  report({ done: 0, total: bookmarks.length });
  try {
    await eachAtOnce(bookmarks, PAGES_AT_ONCE, async ({ id, url }) => {
      if (stopped) return;
      const saved = await saveArticle(id, url).catch((error) => {
        log.warn("Couldn't save an article", error);
        return null;
      });
      if (saved === null) failed++;
      report({ done: progress!.done + 1, total: bookmarks.length });
    });
  } finally {
    report(null);
  }
  return failed;
}
