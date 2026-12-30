"use client";

import { useMemo } from "react";

import { useCachedQuery } from "@/hooks/use-cached-query";
import { buildFolderTree, type FolderRow } from "@/lib/notes/folder-tree";

export const FOLDERS = "SELECT id, name, color, parent_id, sort_rank FROM folders";
export const FOLDER_COUNTS = `SELECT folder_id, COUNT(*) AS n FROM pages
  WHERE deleted_at IS NULL AND json_extract(properties, '$.kind') IS NULL GROUP BY folder_id`;

/** Every folder as a tree, with how many notes each holds, and how many are in none. */
export function useFolders() {
  const { data: rows, isLoading } = useCachedQuery<FolderRow>(FOLDERS);
  const { data: counts, isLoading: isCounting } = useCachedQuery<{ folder_id: string | null; n: number }>(FOLDER_COUNTS);

  return useMemo(() => {
    const known = new Set(rows.map((row) => row.id));
    const byFolder = new Map(counts.flatMap((row) => (row.folder_id ? [[row.folder_id, row.n] as const] : [])));
    const unfiled = counts.reduce((sum, row) => (row.folder_id && known.has(row.folder_id) ? sum : sum + row.n), 0);
    return { rows, tree: buildFolderTree(rows, byFolder), unfiled, isLoading: isLoading || isCounting };
  }, [rows, counts, isLoading, isCounting]);
}
