import { db } from "@/lib/powersync/db";
import type { DbContext } from "@/lib/links/links";
import { bumpTaggedItems } from "@/lib/tags/entity-tags";

interface TagRecord {
  id: string;
  user_id: string | null;
  name: string | null;
  color: string | null;
  created_at: string | null;
}

interface TagLinkRecord {
  id: string;
  user_id: string | null;
  entity_id: string;
  entity_kind: string;
  tag_id: string;
}

/** A deleted tag and everything it was on: enough to put both back exactly. */
interface DeletedTag {
  tag: TagRecord;
  links: TagLinkRecord[];
}

type Database = { writeTransaction<T>(run: (tx: DbContext) => Promise<T>): Promise<T> };

/** The longest name the tag forms accept. */
export const TAG_NAME_MAX = 30;

export async function renameTag(id: string, name: string, database: DbContext = db): Promise<void> {
  await database.execute("UPDATE tags SET name = ? WHERE id = ?", [name, id]);
}

export async function recolorTag(id: string, color: string, database: DbContext = db): Promise<void> {
  await database.execute("UPDATE tags SET color = ? WHERE id = ?", [color, id]);
}

/**
 * Delete a tag and take it off everything. Returns what `restoreDeletedTag` needs,
 * or null when the tag was already gone.
 */
export async function deleteTag(id: string, database: Database = db): Promise<DeletedTag | null> {
  return database.writeTransaction(async (tx) => {
    const [tag] = await tx.getAll<TagRecord>("SELECT id, user_id, name, color, created_at FROM tags WHERE id = ?", [id]);
    if (!tag) return null;
    const links = await tx.getAll<TagLinkRecord>(
      "SELECT id, user_id, entity_id, entity_kind, tag_id FROM entity_tags WHERE tag_id = ?",
      [id],
    );
    await tx.execute("DELETE FROM entity_tags WHERE tag_id = ?", [id]);
    await tx.execute("DELETE FROM tags WHERE id = ?", [id]);
    await bumpTaggedItems(links, tx);
    return { tag, links };
  });
}

/**
 * Put a deleted tag back on everything it was on.
 *
 * Under the same ids, which is what makes it safe whether or not the delete has
 * reached the server: still queued, the insert cancels it (`collapseCrudOps`);
 * already sent, the rows are simply new again. The tag goes in first, since its
 * links reference it and the upload keeps that order.
 */
export async function restoreDeletedTag({ tag, links }: DeletedTag, database: Database = db): Promise<void> {
  await database.writeTransaction(async (tx) => {
    const [present] = await tx.getAll<{ id: string }>("SELECT id FROM tags WHERE id = ?", [tag.id]);
    if (!present) {
      await tx.execute("INSERT INTO tags (id, user_id, name, color, created_at) VALUES (?, ?, ?, ?, ?)", [
        tag.id, tag.user_id, tag.name, tag.color, tag.created_at,
      ]);
    }
    const kept = new Set(
      (await tx.getAll<{ id: string }>("SELECT id FROM entity_tags WHERE tag_id = ?", [tag.id])).map((row) => row.id),
    );
    const missing = links.filter((link) => !kept.has(link.id));
    for (const link of missing) {
      await tx.execute("INSERT INTO entity_tags (id, user_id, entity_id, entity_kind, tag_id) VALUES (?, ?, ?, ?, ?)", [
        link.id, link.user_id, link.entity_id, link.entity_kind, link.tag_id,
      ]);
    }
    await bumpTaggedItems(missing, tx);
  });
}
