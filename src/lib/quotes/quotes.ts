import { v4 as uuidv4 } from "uuid";

import { deleteEntityEdges, reconcileEntityRefs } from "@/lib/links/links";
import { formatRefToken } from "@/lib/links/tokens";
import { deleteSubjectOccurrences } from "@/lib/events/events";
import { ensureSystemPage, nextSortRank } from "@/lib/notes/notes";
import { db } from "@/lib/powersync/db";
import { getCurrentUserId } from "@/lib/shared/auth";
import { SQL_UTC_NOW_EXPRESSION } from "@/lib/shared/debounced-update";

/**
 * Quotes are stored in the notes backend as one feature-owned "system page"
 * (kind "quote") whose blocks are the quotes — each a `type="quote"` block
 * whose `content` is JSON `{ text, author, link, favorite }`. System pages are hidden
 * from every /notes listing, so quotes never leak into the notes app.
 *
 * The page holds a single collection ("library"). `ensureSystemPage` seeds an
 * empty `type="text"` starter block, which is ignored (we only read `quote`
 * blocks).
 */

export const QUOTES_KEY = "library";
export const QUOTE_BLOCK_TYPE = "quote";

export interface Quote {
  id: string;
  text: string;
  author: string;
  /** Optional source URL the quote came from. */
  link: string;
  favorite: boolean;
  /** When it was saved. Absent on quotes kept before this was recorded. */
  addedAt?: string;
  /** The bookmark whose article it was taken from. */
  bookmarkId?: string;
  sortRank: string;
}

/** Shape stored in `blocks.content` for a quote block. */
interface QuoteContent {
  text: string;
  author: string;
  link: string;
  favorite: boolean;
  /** When it was saved. Absent on quotes kept before this was recorded. */
  addedAt?: string;
  /** The bookmark whose article it was taken from. */
  bookmarkId?: string;
}

/** Idempotently create the quotes page. Returns its id. */
export async function ensureQuotesPage(): Promise<string> {
  return ensureSystemPage({ kind: "quote", key: QUOTES_KEY, title: "Quotes" });
}

/** Parse a `blocks.content` string into a Quote, tolerating malformed rows. */
export function parseQuoteContent(raw: string | null | undefined): QuoteContent {
  try {
    const parsed = JSON.parse(raw ?? "{}") as Partial<QuoteContent>;
    return {
      text: typeof parsed.text === "string" ? parsed.text : "",
      author: typeof parsed.author === "string" ? parsed.author : "",
      link: typeof parsed.link === "string" ? parsed.link : "",
      favorite: parsed.favorite === true,
      // Carried through, or an edit would erase when the quote was saved and it
      // would drop out of that day's intake.
      addedAt: typeof parsed.addedAt === "string" ? parsed.addedAt : undefined,
      ...(typeof parsed.bookmarkId === "string" && { bookmarkId: parsed.bookmarkId }),
    };
  } catch {
    return { text: "", author: "", link: "", favorite: false };
  }
}

/** Append a new quote to the collection. Returns the new block id. */
export async function createQuote(input: { id?: string; text?: string; author?: string; link?: string; bookmarkId?: string } = {}): Promise<string> {
  const pageId = await ensureQuotesPage();
  const userId = await getCurrentUserId();
  const id = input.id ?? uuidv4();
  const now = new Date().toISOString();
  const sortRank = await nextSortRank(pageId, QUOTE_BLOCK_TYPE);
  const content: QuoteContent = {
    text: input.text ?? "",
    author: input.author ?? "",
    link: input.link?.trim() ?? "",
    favorite: false,
    addedAt: now,
    ...(input.bookmarkId && { bookmarkId: input.bookmarkId }),
  };
  await db.execute(
    `INSERT INTO blocks (id, user_id, page_id, parent_block_id, type, content, sort_rank, updated_at)
     VALUES (?, ?, ?, NULL, ?, ?, ?, ?)`,
    [id, userId, pageId, QUOTE_BLOCK_TYPE, JSON.stringify(content), sortRank, now],
  );
  if (input.bookmarkId) await linkQuote(id, content.text, input.bookmarkId);
  return id;
}

/**
 * Makes a quote's links match it: those in its words, and the bookmark it came from. Both in
 * one call, because whatever a call leaves out is unlinked.
 */
export async function linkQuote(id: string, text: string, bookmarkId?: string): Promise<void> {
  await reconcileEntityRefs(id, [text, bookmarkId ? formatRefToken({ label: "Source", kind: "bookmark", id: bookmarkId }) : null]);
}

/** Overwrite a quote's editable fields (favorite unchanged). */
export async function updateQuote(
  id: string,
  patch: Partial<Pick<QuoteContent, "text" | "author" | "link">>,
): Promise<void> {
  if (Object.keys(patch).length === 0) return;
  const current = await readQuoteContent(id);
  if (!current) return;
  await writeQuoteContent(id, { ...current, ...patch });
}

/** Flip a quote's favorite flag. */
export async function toggleFavorite(id: string): Promise<void> {
  const current = await readQuoteContent(id);
  if (!current) return;
  await writeQuoteContent(id, { ...current, favorite: !current.favorite });
}

export async function deleteQuote(id: string): Promise<void> {
  await db.execute(`DELETE FROM blocks WHERE id = ?`, [id]);
  await deleteEntityEdges(id);
  await deleteSubjectOccurrences(id);
}

async function readQuoteContent(id: string): Promise<QuoteContent | null> {
  const row = await db.getOptional<{ content: string | null }>(
    `SELECT content FROM blocks WHERE id = ? LIMIT 1`,
    [id],
  );
  return row ? parseQuoteContent(row.content) : null;
}

async function writeQuoteContent(id: string, content: QuoteContent): Promise<void> {
  await db.execute(
    `UPDATE blocks SET content = ?, updated_at = ${SQL_UTC_NOW_EXPRESSION} WHERE id = ?`,
    [JSON.stringify(content), id],
  );
}

