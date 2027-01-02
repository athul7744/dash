"use client";

import { useMemo } from "react";
import { useQuery } from "@powersync/react";

import { refTypeSql } from "@/lib/links/links";
import { useSearchIndexReady } from "@/hooks/use-search-index";
import { canBeMentioned, hasMention, mentionMatch, mentionProbes } from "@/lib/notes/mentions";
import { CHANGED_NOTES_SQL } from "@/lib/search/search-index";

export interface UnlinkedMention {
  block_id: string;
  page_id: string;
  page_title: string | null;
  content: string | null;
  /** 1 when that note is read-only, so its text can't be changed from here. */
  read_only: number | null;
}

/** Blocks of other notes read at most, newest first. */
const MOST_READ = 300;

/** Lines in other notes that write this note's title without a link to it. */
export function useUnlinkedMentions(pageId: string, title: string): UnlinkedMention[] {
  const isIndexReady = useSearchIndexReady();
  const asks = canBeMentioned(title);
  const probes = mentionProbes(title);
  // The index is a moment behind an edit, so notes it hasn't read yet are looked through as well.
  const match = isIndexReady ? mentionMatch(title) : null;
  const inNotes = match ? `b.page_id IN (SELECT entity_id FROM search_index WHERE search_index MATCH ? AND kind = 'note' UNION ALL ${CHANGED_NOTES_SQL}) AND` : "";
  const { data = [] } = useQuery<UnlinkedMention>(
    asks
      ? `SELECT b.id AS block_id, b.page_id AS page_id, p.title AS page_title, b.content AS content, json_extract(p.properties, '$.locked') AS read_only
         FROM blocks b JOIN pages p ON p.id = b.page_id
         WHERE ${inNotes} ${probes.map(() => "instr(lower(b.content), lower(?)) > 0").join(" AND ")} AND b.page_id != ? AND b.deleted_at IS NULL AND p.deleted_at IS NULL
           AND json_extract(p.properties, '$.kind') IS NULL
           AND NOT EXISTS (SELECT 1 FROM edges e WHERE e.source_block_id = b.id AND e.target_id = ? AND ${refTypeSql("e")})
         ORDER BY b.updated_at DESC LIMIT ${MOST_READ}`
      : "SELECT NULL AS block_id WHERE 0",
    asks ? [...(match ? [match] : []), ...probes, pageId, pageId] : [],
  );
  return useMemo(() => data.filter((row) => hasMention(row.content, title)), [data, title]);
}
