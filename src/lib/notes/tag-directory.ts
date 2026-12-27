import type { PageLink, TagDirectoryEntry } from "@/components/notes/page/types";

/**
 * Every tag in use on a note, with its pages, most used first. Built from all
 * pages rather than the ones loaded into a list, so the counts are true.
 */
export function buildTagDirectory(
  pages: readonly PageLink[],
  tags: readonly { id: string; name: string | null; color: string | null }[],
  tagsByPage: ReadonlyMap<string, readonly string[]>,
): TagDirectoryEntry[] {
  const byId = new Map<string, TagDirectoryEntry>(
    tags.map((tag) => [tag.id, { id: tag.id, name: tag.name?.trim() || "Tag", color: tag.color || "slate", pages: [] }]),
  );
  for (const page of pages) {
    for (const tagId of tagsByPage.get(page.id) ?? []) byId.get(tagId)?.pages.push(page);
  }
  return [...byId.values()]
    .filter((entry) => entry.pages.length > 0)
    .sort((a, b) => b.pages.length - a.pages.length || a.name.localeCompare(b.name));
}

/** The pages carrying a tag, or all of them when no tag is chosen. */
export function filterByTag<T extends { tags: { id: string }[] }>(pages: T[], tagId: string | null): T[] {
  return tagId ? pages.filter((page) => page.tags.some((tag) => tag.id === tagId)) : pages;
}
