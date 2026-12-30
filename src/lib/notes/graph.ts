/**
 * Pure, React-free helpers for the notes graph view.
 *
 * The database stores links as block -> page `edges` rows (`type = 'page_ref'`).
 * `buildGraph` collapses those to an undirected page -> page graph (deduped,
 * self-links dropped, repeated links weighted). `neighborhood` walks that graph
 * to a given depth for the hover highlight and the details-rail local graph.
 *
 * Kept side-effect free so it can be unit tested without PowerSync or a DOM.
 */

import type { RefKind } from "@/lib/links/tokens";

/** A node as the graph cares about it (shape produced by the hook). */
export type GraphPageInput = {
  id: string;
  kind: RefKind;
  title: string;
  emoji: string | null;
  /** CSS color for the node fill (page tag, or the app accent for other kinds). */
  tagColor: string | null;
};

/** A resolved entity -> entity edge (both endpoints are node ids). */
export type PageEdgeRow = {
  source: string | null;
  target: string | null;
};

export type GraphNode = {
  id: string;
  kind: RefKind;
  title: string;
  emoji: string | null;
  tagColor: string | null;
  /** Number of distinct nodes this one is linked to (undirected). */
  degree: number;
};

export type GraphLink = {
  source: string;
  target: string;
  /** How many block-level references collapsed into this page pair. */
  weight: number;
};

export type NoteGraph = {
  nodes: GraphNode[];
  links: GraphLink[];
};

/**
 * Collapse block->page edge rows into an undirected, deduped page->page graph.
 * Only pages present in `pages` become nodes; edges touching an unknown page
 * (e.g. an unresolved link) or a self-link are dropped.
 *
 * Pairs are held in a nested map rather than under a concatenated key, so the
 * two ids are never packed into one string and pulled apart again. The version
 * that did was broken by a commit stripping the NUL bytes it used as the
 * separator: every link then pointed at a single character, no node reached
 * degree 1, and the whole vault rendered as orphan clusters.
 */
export function buildGraph(pages: GraphPageInput[], edgeRows: PageEdgeRow[]): NoteGraph {
  const known = new Set(pages.map((p) => p.id));
  /** lower id -> higher id -> the link, so each unordered pair is held once. */
  const pairs = new Map<string, Map<string, GraphLink>>();

  for (const row of edgeRows) {
    const { source, target } = row;
    if (!source || !target || source === target) continue;
    if (!known.has(source) || !known.has(target)) continue;
    const [lo, hi] = source < target ? [source, target] : [target, source];
    let byTarget = pairs.get(lo);
    if (!byTarget) {
      byTarget = new Map();
      pairs.set(lo, byTarget);
    }
    const existing = byTarget.get(hi);
    if (existing) existing.weight += 1;
    else byTarget.set(hi, { source: lo, target: hi, weight: 1 });
  }

  const links = [...pairs.values()].flatMap((byTarget) => [...byTarget.values()]);
  const degree = new Map<string, number>();
  for (const link of links) {
    degree.set(link.source, (degree.get(link.source) ?? 0) + 1);
    degree.set(link.target, (degree.get(link.target) ?? 0) + 1);
  }

  const nodes: GraphNode[] = pages.map((p) => ({
    id: p.id,
    kind: p.kind,
    title: p.title,
    emoji: p.emoji,
    tagColor: p.tagColor,
    degree: degree.get(p.id) ?? 0,
  }));

  return { nodes, links };
}

/** Undirected adjacency list keyed by node id. */
export function buildAdjacency(links: GraphLink[]): Map<string, Set<string>> {
  const adjacency = new Map<string, Set<string>>();
  const add = (from: string, to: string) => {
    let set = adjacency.get(from);
    if (!set) {
      set = new Set<string>();
      adjacency.set(from, set);
    }
    set.add(to);
  };
  for (const link of links) {
    add(link.source, link.target);
    add(link.target, link.source);
  }
  return adjacency;
}

/**
 * Breadth-first walk from `startId` out to `depth` hops. Returns a map of
 * reachable node id -> distance (the start node is distance 0). `depth <= 0`
 * yields just the start node. Accepts a prebuilt adjacency to avoid rebuilding
 * it on every hover.
 */
export function neighborhood(
  startId: string,
  linksOrAdjacency: GraphLink[] | Map<string, Set<string>>,
  depth: number,
): Map<string, number> {
  const adjacency = Array.isArray(linksOrAdjacency)
    ? buildAdjacency(linksOrAdjacency)
    : linksOrAdjacency;

  const distances = new Map<string, number>([[startId, 0]]);
  let frontier = [startId];
  for (let d = 0; d < Math.max(0, depth); d++) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const neighbor of adjacency.get(id) ?? []) {
        if (!distances.has(neighbor)) {
          distances.set(neighbor, d + 1);
          next.push(neighbor);
        }
      }
    }
    if (next.length === 0) break;
    frontier = next;
  }
  return distances;
}

/** A page with no links to any other page. */
export function isOrphan(node: GraphNode): boolean {
  return node.degree === 0;
}

/** Where the graph is seen from: a point `p` is drawn at `p * k + (x, y)`. */
export type Camera = { x: number; y: number; k: number };
export type Size = { width: number; height: number };
/** Screen space, in pixels, that something else covers. */
export type Insets = { right: number; bottom: number };
/** Something on the canvas. `r` grows with the zoom; `label`, its name's width, does not. */
export type Spot = { x: number; y: number; r: number; label?: number };

/** A name under its node: the gap, and the line's height. */
export const LABEL_GAP = 3;
export const LABEL_HEIGHT = 16;
const FIT_MARGIN = 14;

/** The camera that shows every spot with its name, or null when there are none. */
export function fitCamera(spots: Spot[], size: Size, maxZoom: number, insets: Insets = { right: 0, bottom: 0 }): Camera | null {
  if (spots.length === 0) return null;
  const width = Math.max(1, size.width - insets.right - FIT_MARGIN * 2);
  const height = Math.max(1, size.height - insets.bottom - FIT_MARGIN * 2);
  let k = maxZoom;
  let left = 0, right = 0, top = 0, bottom = 0;
  // Names keep their size at any zoom, so the fit is found in a few steps.
  for (let step = 0; step < 10; step++) {
    left = top = Infinity;
    right = bottom = -Infinity;
    for (const spot of spots) {
      const across = Math.max(spot.r * k, (spot.label ?? 0) / 2);
      left = Math.min(left, spot.x * k - across);
      right = Math.max(right, spot.x * k + across);
      top = Math.min(top, (spot.y - spot.r) * k);
      bottom = Math.max(bottom, (spot.y + spot.r) * k + (spot.label ? LABEL_GAP + LABEL_HEIGHT : 0));
    }
    const over = Math.min(width / (right - left), height / (bottom - top));
    if (over >= 1) break;
    k *= over;
  }
  return { k, x: FIT_MARGIN + (width - left - right) / 2, y: FIT_MARGIN + (height - top - bottom) / 2 };
}

export type LabelSide = "below" | "above";

/**
 * Which names to draw, given the nodes on screen in order of importance. A name
 * goes under its node, or over it, where it covers no other name and no node
 * large enough to read. Failing that it may cover nodes much smaller than its own,
 * so a hub in a crowd is still named. One with no such place waits for more room.
 * No more than `most` are drawn, so the least linked don't take the room at the edges.
 */
export function pickLabels(spots: (Spot & { id: string; label: number })[], camera: Camera, size: Size, taken: Spot[] = [], most = Infinity): Map<string, LabelSide> {
  const picked = new Map<string, LabelSide>();
  const boxes: [left: number, top: number, right: number, bottom: number][] = [];
  const box = (spot: Spot): (typeof boxes)[number] => {
    const x = spot.x * camera.k + camera.x, y = spot.y * camera.k + camera.y, r = spot.r * camera.k;
    return [x - r, y - r, x + r, y + r];
  };
  for (const spot of taken) boxes.push(box(spot));
  const nodes = spots.map(box);
  const large = nodes.filter(([left, , right]) => right - left >= 14);

  spots.forEach((spot, index) => {
    if (picked.size >= most) return;
    const own = nodes[index];
    const middle = (own[0] + own[2]) / 2;
    if (own[2] < 0 || own[0] > size.width || own[3] < 0 || own[1] > size.height) return;
    for (const [side, over] of [["below", 0], ["above", 0], ["below", 0.7], ["above", 0.7]] as const) {
      const top = side === "below" ? own[3] + LABEL_GAP : own[1] - LABEL_GAP - LABEL_HEIGHT;
      const left = middle - spot.label / 2, right = middle + spot.label / 2, bottom = top + LABEL_HEIGHT;
      const free = (other: (typeof boxes)[number]) => other === own || other[0] >= right || other[2] <= left || other[1] >= bottom || other[3] <= top;
      if (left < 0 || right > size.width || top < 0 || bottom > size.height || !boxes.every(free) || !large.every((other) => free(other) || other[2] - other[0] < (own[2] - own[0]) * over)) continue;
      boxes.push([left, top, right, bottom]);
      picked.set(spot.id, side);
      return;
    }
  });
  return picked;
}

/** Items whose name holds the words typed. A name that starts with them comes first, then the most linked. */
export function findNodes<T extends { title: string; degree: number }>(nodes: T[], query: string): T[] {
  const words = query.trim().toLowerCase();
  if (!words) return [];
  const starts = (node: T) => (node.title.toLowerCase().startsWith(words) ? 0 : 1);
  return nodes
    .filter((node) => node.title.toLowerCase().includes(words))
    .sort((a, b) => starts(a) - starts(b) || b.degree - a.degree || a.title.localeCompare(b.title));
}
