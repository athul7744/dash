/**
 * Pure text derivation for the search index. Turns a source row (note page,
 * task, or a bookmark/quote/event block) into a flat `{ kind, id, title, body,
 * aux }` document the FTS5 table stores. No DB access here — callers pass the
 * rows in — so every branch is unit-testable and reuses the same parsers the
 * rest of the app already trusts. A link reads as its label everywhere: a body is
 * shown as a result's excerpt, where its `[[…|kind:id]]` code would be noise.
 */

import { extractNoteText } from "@/lib/notes/notes-content";
import { articleText, parseArticle } from "@/lib/bookmarks/article";
import { parseBookmarkContent } from "@/lib/bookmarks/bookmarks";
import { parseQuoteContent } from "@/lib/quotes/quotes";
import { parseEventContent, parseOccurrenceContent } from "@/lib/events/events";
import { stripRefs, type RefKind } from "@/lib/links/tokens";
import { getLinkHost } from "@/lib/tasks/tasks";

/** One row of the FTS index — the unit a user navigates to. */
export type SearchDoc = { kind: RefKind; id: string; title: string; body: string; aux: string };

/** Block kinds that live on a system page and map 1:1 to a search entity. */
export type BlockEntityKind = "bookmark" | "quote" | "event";

const join = (parts: Array<string | null | undefined>) => parts.filter(Boolean).join(" ").trim();

// `tagNames` is a pre-joined string of the entity's tag names (from entity_tags);
// the reconciler resolves it and passes it in so this stays pure/DB-free.
export function deriveTask(row: { id: string; title: string | null; link: string | null }, tagNames = ""): SearchDoc {
  return {
    kind: "task",
    id: row.id,
    title: stripRefs(row.title ?? "") || "Untitled task",
    body: "",
    aux: join([tagNames, row.link]),
  };
}

/** A note page's searchable text = its title + every note block's plain text. */
export function deriveNotePage(page: { id: string; title: string | null }, blockContents: Array<string | null>, tagNames = ""): SearchDoc {
  return {
    kind: "note",
    id: page.id,
    title: (page.title ?? "").trim() || "Untitled note",
    body: join(blockContents.map((c) => stripRefs(extractNoteText(c)))),
    aux: tagNames,
  };
}

/**
 * A day's journal. Its date is left out of the index, or "mon" would find every
 * Monday; `searchEntities` puts it back as the title. No text, no row.
 */
export function deriveJournalPage(page: { id: string }, blockContents: Array<string | null>): SearchDoc {
  return { kind: "day", id: page.id, title: "", body: join(blockContents.map((c) => stripRefs(extractNoteText(c)))), aux: "" };
}

/** `article` is the content of a bookmark's saved article, if it has one. */
export function deriveBlockEntity(kind: BlockEntityKind, row: { id: string; content: string | null }, tagNames = "", article: string | null = null): SearchDoc {
  switch (kind) {
    case "bookmark": {
      const b = parseBookmarkContent(row.content);
      const host = getLinkHost(b.url) ?? "";
      const saved = article ? parseArticle(article) : null;
      return {
        kind,
        id: row.id,
        title: b.title || host || b.url || "Untitled bookmark",
        body: join([stripRefs(b.note), saved && articleText(saved)]),
        aux: join([b.url, host, tagNames]),
      };
    }
    case "quote": {
      const q = parseQuoteContent(row.content);
      return {
        kind,
        id: row.id,
        title: stripRefs(q.text ?? "") || "Untitled quote",
        body: stripRefs(q.text),
        aux: join([q.author, q.link, getLinkHost(q.link) ?? ""]),
      };
    }
    case "event": {
      const e = parseEventContent(row.content);
      return {
        kind,
        id: row.id,
        title: stripRefs(e.title ?? "") || "Untitled event",
        body: "",
        aux: tagNames,
      };
    }
  }
}

/** A logged occurrence — kept in its own index (timeline search only, not ⌘K). */
export type OccurrenceDoc = {
  occId: string;
  thingId: string;
  thingKind: string;
  at: string;
  action: string;
  place: string;
  note: string;
};

export function deriveOccurrence(row: { id: string; content: string | null }): OccurrenceDoc {
  const c = parseOccurrenceContent(row.content);
  return { occId: row.id, thingId: c.subjectId, thingKind: c.subjectKind, at: c.at, action: c.action, place: c.place, note: c.note };
}
