/** The folder tree, worked out from its rows. No database here. */

export interface FolderRow {
  id: string;
  name: string | null;
  color: string | null;
  parent_id: string | null;
  sort_rank: string | null;
}

export interface FolderNode {
  id: string;
  name: string;
  color: string;
  parentId: string | null;
  depth: number;
  /** Notes in this folder itself. */
  count: number;
  /** Those, and the ones in every folder inside it. */
  total: number;
  children: FolderNode[];
}

/** The nearest parent that can be shown, or null for the top level. */
function parentsOf(rows: readonly FolderRow[]): Map<string, string | null> {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const parents = new Map(rows.map((row) => [row.id, row.parent_id && byId.has(row.parent_id) ? row.parent_id : null]));
  // Two devices can each move a folder into the other. Cut such a loop at one
  // folder, the same on every device, or none of them would hang from anything.
  for (const { id } of [...rows].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const seen = new Set([id]);
    for (let at = parents.get(id) ?? null; at; at = parents.get(at) ?? null) {
      if (at === id) parents.set(id, null);
      if (seen.has(at)) break;
      seen.add(at);
    }
  }
  return parents;
}

const byOrder = (a: FolderRow, b: FolderRow) =>
  (a.sort_rank ?? "") < (b.sort_rank ?? "") ? -1
  : (a.sort_rank ?? "") > (b.sort_rank ?? "") ? 1
  : (a.name ?? "").localeCompare(b.name ?? "") || (a.id < b.id ? -1 : 1);

/** The folders at the top level, each holding its own. `counts` is notes by folder id. */
export function buildFolderTree(rows: readonly FolderRow[], counts: ReadonlyMap<string, number> = new Map()): FolderNode[] {
  const parents = parentsOf(rows);
  const inside = new Map<string | null, FolderRow[]>();
  for (const row of [...rows].sort(byOrder)) {
    const parent = parents.get(row.id) ?? null;
    inside.set(parent, [...(inside.get(parent) ?? []), row]);
  }
  const build = (parentId: string | null, depth: number): FolderNode[] =>
    (inside.get(parentId) ?? []).map((row) => {
      const children = build(row.id, depth + 1);
      const count = counts.get(row.id) ?? 0;
      return {
        id: row.id,
        name: row.name?.trim() || "Folder",
        color: row.color || "slate",
        parentId,
        depth,
        count,
        total: children.reduce((sum, child) => sum + child.total, count),
        children,
      };
    });
  return build(null, 0);
}

/** The folders with something in `counts`, in them or further in, and those numbers in place of their own. */
export function foldersWith(tree: readonly FolderNode[], counts: ReadonlyMap<string, number>): FolderNode[] {
  return tree.flatMap((node) => {
    const children = foldersWith(node.children, counts);
    const count = counts.get(node.id) ?? 0;
    const total = children.reduce((sum, child) => sum + child.total, count);
    return total > 0 ? [{ ...node, children, count, total }] : [];
  });
}

/** Every folder in the order the tree shows them. */
export function flattenFolders(tree: readonly FolderNode[]): FolderNode[] {
  return tree.flatMap((node) => [node, ...flattenFolders(node.children)]);
}

/** From the top level down to the folder itself. Empty when it isn't there. */
export function folderPath(tree: readonly FolderNode[], id: string | null | undefined): FolderNode[] {
  for (const node of tree) {
    if (node.id === id) return [node];
    const below = folderPath(node.children, id);
    if (below.length > 0) return [node, ...below];
  }
  return [];
}

/** Whether `id` is `ancestorId` or somewhere inside it: a folder can't move there. */
export function isInside(rows: readonly Pick<FolderRow, "id" | "parent_id">[], id: string | null, ancestorId: string): boolean {
  const parents = new Map(rows.map((row) => [row.id, row.parent_id]));
  const seen = new Set<string>();
  for (let at = id; at && !seen.has(at); at = parents.get(at) ?? null) {
    if (at === ancestorId) return true;
    seen.add(at);
  }
  return false;
}

/**
 * How many levels folders nest: one at the top is level 1. Kept here and not in the
 * database, so an upload can't be refused over it. Two devices moving folders
 * offline can still end up past it, and those folders show and work as any other.
 */
export const MAX_FOLDER_LEVELS = 5;

/**
 * Whether a folder can go in `parentId`: a new one, or `movingId` with all that is
 * inside it. A branch already past the limit may move wherever it gets no deeper.
 */
export function fitsInside(rows: readonly FolderRow[], parentId: string | null, movingId?: string): boolean {
  const all = flattenFolders(buildFolderTree(rows));
  const levelOf = (id: string | null) => (all.find((folder) => folder.id === id)?.depth ?? -1) + 1;
  const moving = all.find((folder) => folder.id === movingId);
  const deepest = moving ? Math.max(...flattenFolders([moving]).map((folder) => folder.depth)) + 1 : 0;
  const levels = moving ? deepest - moving.depth : 1;
  return levelOf(parentId) + levels <= Math.max(MAX_FOLDER_LEVELS, deepest);
}
