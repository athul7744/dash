import { v4 as uuidv4 } from "uuid";

import type { DbContext } from "@/lib/links/links";
import { fitsInside, isInside, MAX_FOLDER_LEVELS, type FolderRow } from "@/lib/notes/folder-tree";
import { db } from "@/lib/powersync/db";
import { requireServerTable, ServerOutdatedError } from "@/lib/powersync/server-tables";
import { getCurrentUserId } from "@/lib/shared/auth";
import { SQL_UTC_NOW_EXPRESSION } from "@/lib/shared/debounced-update";
import { getNextRank } from "@/lib/shared/ranked-order";

type Database = DbContext & { writeTransaction<T>(run: (tx: DbContext) => Promise<T>): Promise<T> };

export const FOLDER_NAME_MAX = 60;

/** A folder that can't go where it was put, with a message to show as it is. */
export class FolderPlaceError extends Error {}

const TOO_DEEP = `Folders can go ${MAX_FOLDER_LEVELS} levels deep`;

/** What to tell the user: the reason when there is one, else `fallback`. */
export const folderProblem = (error: unknown, fallback: string) =>
  error instanceof FolderPlaceError || error instanceof ServerOutdatedError ? error.message : fallback;

type StoredFolder = FolderRow & { user_id: string | null; created_at: string | null; updated_at: string | null };

/** A deleted folder, and what was in it: enough to put everything back. */
export interface DeletedFolder {
  folder: StoredFolder;
  folderIds: string[];
  pageIds: string[];
}

async function rankInside(parentId: string | null, ctx: DbContext): Promise<string> {
  const rows = await ctx.getAll<{ sort_rank: string | null }>("SELECT sort_rank FROM folders WHERE parent_id IS ?", [parentId]);
  return getNextRank(rows.map((row) => row.sort_rank));
}

/**
 * Add a folder after the others in the same place, and return its id. The one
 * place a folder begins, so the one that asks whether the account can keep it.
 */
export async function createFolder(input: { name: string; color: string; parentId?: string | null }, database: Database = db): Promise<string> {
  await requireServerTable("folders");
  const id = uuidv4();
  const parentId = input.parentId ?? null;
  if (!fitsInside(await database.getAll<FolderRow>("SELECT * FROM folders"), parentId)) throw new FolderPlaceError(TOO_DEEP);
  await database.execute(
    `INSERT INTO folders (id, user_id, name, color, parent_id, sort_rank, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ${SQL_UTC_NOW_EXPRESSION}, ${SQL_UTC_NOW_EXPRESSION})`,
    [id, await getCurrentUserId(), input.name, input.color, parentId, await rankInside(parentId, database)],
  );
  return id;
}

export async function updateFolder(id: string, changes: { name?: string; color?: string }, database: Database = db): Promise<void> {
  const fields = (["name", "color"] as const).filter((field) => changes[field] !== undefined);
  if (fields.length === 0) return;
  await database.execute(
    `UPDATE folders SET ${fields.map((field) => `${field} = ?`).join(", ")}, updated_at = ${SQL_UTC_NOW_EXPRESSION} WHERE id = ?`,
    [...fields.map((field) => changes[field]), id],
  );
}

/** Folders and notes acted on together, by id. */
export interface FolderItems {
  folderIds: string[];
  pageIds: string[];
}

/** Where moved items were, to put them back. */
export interface MovedItems {
  to: string | null;
  folders: { id: string; parent_id: string | null; sort_rank: string | null }[];
  pages: { id: string; folder_id: string | null }[];
}

/** Put folders, with all that is in them, and notes in a folder, or at the top. All of them, or none if one can't go there. */
export async function moveItems({ folderIds, pageIds }: FolderItems, to: string | null, database: Database = db): Promise<MovedItems> {
  return database.writeTransaction(async (tx) => {
    const rows = await tx.getAll<FolderRow>("SELECT * FROM folders");
    const folders = folderIds.flatMap((id) => rows.filter((row) => row.id === id && (row.parent_id ?? null) !== to));
    for (const { id } of folders) {
      if (isInside(rows, to, id)) throw new FolderPlaceError("A folder can't go inside itself");
      if (!fitsInside(rows, to, id)) throw new FolderPlaceError(TOO_DEEP);
    }
    for (const { id } of folders)
      await tx.execute(`UPDATE folders SET parent_id = ?, sort_rank = ?, updated_at = ${SQL_UTC_NOW_EXPRESSION} WHERE id = ?`, [to, await rankInside(to, tx), id]);
    const pages = await tx.getAll<{ id: string; folder_id: string | null }>("SELECT id, folder_id FROM pages WHERE id IN (SELECT value FROM json_each(?)) AND folder_id IS NOT ?", [JSON.stringify(pageIds), to]);
    await tx.execute("UPDATE pages SET folder_id = ? WHERE id IN (SELECT value FROM json_each(?))", [to, JSON.stringify(pages.map((page) => page.id))]);
    return { to, folders: folders.map(({ id, parent_id, sort_rank }) => ({ id, parent_id, sort_rank })), pages };
  });
}

/** Put moved items back, except one that has been moved again since. */
export async function undoMove({ to, folders, pages }: MovedItems, database: Database = db): Promise<void> {
  await database.writeTransaction(async (tx) => {
    for (const { id, parent_id, sort_rank } of folders)
      await tx.execute(`UPDATE folders SET parent_id = ?, sort_rank = ?, updated_at = ${SQL_UTC_NOW_EXPRESSION} WHERE id = ? AND parent_id IS ?`, [parent_id, sort_rank, id, to]);
    for (const { id, folder_id } of pages) await tx.execute("UPDATE pages SET folder_id = ? WHERE id = ? AND folder_id IS ?", [folder_id, id, to]);
  });
}

/** Put a note in a folder, or in none. Filing isn't an edit, so the note keeps its date. */
export async function setPageFolder(pageId: string, folderId: string | null, database: Database = db): Promise<void> {
  await database.execute("UPDATE pages SET folder_id = ? WHERE id = ?", [folderId, pageId]);
}

/**
 * Delete a folder and nothing in it: its folders move up to where it was, and its
 * notes are in none. Done here as well as by the server's foreign keys, since a
 * device that doesn't sync has none.
 */
export async function deleteFolder(id: string, database: Database = db): Promise<DeletedFolder | null> {
  return database.writeTransaction((tx) => deleteFolderIn(tx, id));
}

/** The same, as part of a larger write. */
export async function deleteFolderIn(tx: DbContext, id: string): Promise<DeletedFolder | null> {
  const [folder] = await tx.getAll<StoredFolder>("SELECT * FROM folders WHERE id = ?", [id]);
  if (!folder) return null;
  const folders = await tx.getAll<{ id: string }>("SELECT id FROM folders WHERE parent_id = ?", [id]);
  const pages = await tx.getAll<{ id: string }>("SELECT id FROM pages WHERE folder_id = ?", [id]);
  await tx.execute(`UPDATE folders SET parent_id = ?, updated_at = ${SQL_UTC_NOW_EXPRESSION} WHERE parent_id = ?`, [folder.parent_id, id]);
  await tx.execute("UPDATE pages SET folder_id = NULL WHERE folder_id = ?", [id]);
  await tx.execute("DELETE FROM folders WHERE id = ?", [id]);
  return { folder, folderIds: folders.map((row) => row.id), pageIds: pages.map((row) => row.id) };
}

/** Put a deleted folder back under its own id, with what was in it and hasn't been moved since. */
export async function restoreDeletedFolder(deleted: DeletedFolder, database: Database = db): Promise<void> {
  await database.writeTransaction((tx) => restoreFolderIn(tx, deleted));
}

/** The same, as part of a larger write. */
export async function restoreFolderIn(tx: DbContext, { folder, folderIds, pageIds }: DeletedFolder): Promise<void> {
  await tx.execute(
    `INSERT INTO folders (id, user_id, name, color, parent_id, sort_rank, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ${SQL_UTC_NOW_EXPRESSION})`,
    [folder.id, folder.user_id, folder.name, folder.color, folder.parent_id, folder.sort_rank, folder.created_at],
  );
  for (const id of folderIds) await tx.execute("UPDATE folders SET parent_id = ? WHERE id = ? AND parent_id IS ?", [folder.id, id, folder.parent_id]);
  await tx.execute("UPDATE pages SET folder_id = ? WHERE id IN (SELECT value FROM json_each(?)) AND folder_id IS NULL", [folder.id, JSON.stringify(pageIds)]);
}
