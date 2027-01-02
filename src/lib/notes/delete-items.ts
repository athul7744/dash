import { buildFolderTree, flattenFolders, isInside, type FolderRow } from "@/lib/notes/folder-tree";
import { deleteFolderIn, restoreFolderIn, type DeletedFolder, type FolderItems } from "@/lib/notes/folders";
import { db } from "@/lib/powersync/db";
import { setNotesTrashed } from "@/lib/shared/trash";

/**
 * Delete folders and move notes to Trash in one write, and return what undoes it.
 * What the folders hold is kept, as when one is deleted alone, or with
 * `withContents` goes too.
 */
export async function deleteItems({ folderIds, pageIds }: FolderItems, withContents: boolean): Promise<() => Promise<void>> {
  const deleted: DeletedFolder[] = [];
  const notes = await db.writeTransaction(async (tx) => {
    const rows = await tx.getAll<FolderRow>("SELECT * FROM folders");
    const going = flattenFolders(buildFolderTree(rows)).filter(({ id }) => folderIds.some((top) => (withContents ? isInside(rows, id, top) : id === top)));
    const inside = withContents
      ? await tx.getAll<{ id: string }>("SELECT id FROM pages WHERE deleted_at IS NULL AND folder_id IN (SELECT value FROM json_each(?))", [JSON.stringify(going.map((folder) => folder.id))])
      : [];
    // The innermost first, so none is moved up only to be deleted next.
    for (const { id } of going.reverse()) {
      const folder = await deleteFolderIn(tx, id);
      if (folder) deleted.unshift(folder);
    }
    const ids = [...pageIds, ...inside.map((page) => page.id)];
    await setNotesTrashed(tx, ids, true);
    return ids;
  });

  return () =>
    db.writeTransaction(async (tx) => {
      for (const folder of deleted) await restoreFolderIn(tx, folder);
      await setNotesTrashed(tx, notes, false);
    });
}
