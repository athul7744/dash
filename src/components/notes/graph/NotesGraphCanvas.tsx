"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";

import {
  buildAdjacency, fitCamera, LABEL_GAP, LABEL_HEIGHT, neighborhood, pickLabels,
  type Camera, type GraphLink, type Insets, type Size, type Spot,
} from "@/lib/notes/graph";
import type { GraphCluster, GraphViewNode } from "@/hooks/use-note-graph";
import { REF_KIND_APP, REF_KIND_LABEL, type RefKind, REF_KIND_ICON } from "@/lib/links/tokens";
import { emojiSrc, isEmoji } from "@/components/notes/SpriteIcon";
import { still } from "@/lib/shared/motion";
import { cn } from "@/lib/shared/utils";
import { GRAPH_FLOAT } from "./GraphControls";
import { graphLabel, labelWidth, nodeRadius, sunflower, useGraphLayout, type Places } from "./useGraphLayout";

const MAX_ZOOM = 2.2;
/** A few items are not blown up to fill the screen. */
const FIT_ZOOM = 1.4;
/** Movement below this many pixels is a tap. */
const TAP_SLOP = 6;
/** A node smaller than this on the screen, in pixels across its middle, is a plain dot. */
const ICON_RADIUS = 7.5;
/** In pixels: the small graph has too few nodes for their size to say anything. */
const MINI_RADIUS = 9;
/** Items in an open cluster have no links to size them by. */
const LOOSE_RADIUS = 13;
const NO_INSETS: Insets = { right: 0, bottom: 0 };

// ── Clusters: the items of one app that nothing links to, as one disc ───────
const PUCK_DOTS = 50;
const PUCK_CELL = { width: 104, height: 116 };
/** Grows with the count, slower and slower, up to a limit. */
const puckRadius = (count: number): number => Math.min(34, 20 + Math.sqrt(count) * 2);

type Puck = { kind: RefKind; count: number; x: number; y: number; r: number; scale: number };

/**
 * Sets the clusters beside the linked items and never over them: in rows below
 * on a tall screen, in columns to the left on a wide one. `scale` undoes the
 * zoom that shows everything, so they are the same size whatever they stand by.
 */
function dockPucks(clusters: GraphCluster[], core: Spot[], size: Size, insets: Insets): Puck[] {
  if (clusters.length === 0) return [];
  const width = size.width - insets.right, height = size.height - insets.bottom;
  const beside = core.length > 0 && width > height;
  const line = Math.max(1, Math.floor((beside ? height / PUCK_CELL.height : width / PUCK_CELL.width) - 0.2));
  const lines = Math.ceil(clusters.length / line);
  const room = beside
    ? { width: width - lines * PUCK_CELL.width, height }
    : { width, height: height - lines * PUCK_CELL.height };
  const scale = 1 / (fitCamera(core, room, FIT_ZOOM)?.k ?? 1);
  const left = Math.min(...core.map((s) => s.x - s.r)), right = Math.max(...core.map((s) => s.x + s.r));
  const top = Math.min(...core.map((s) => s.y - s.r)), bottom = Math.max(...core.map((s) => s.y + s.r));

  return clusters.map(({ kind, count }, index) => {
    const row = Math.floor(index / line);
    const inRow = Math.min(line, clusters.length - row * line);
    const along = (index % line) - (inRow - 1) / 2;
    const r = puckRadius(count);
    if (core.length === 0) return { kind, count, x: along * PUCK_CELL.width, y: row * PUCK_CELL.height, r, scale };
    const out = (row + 0.5) * (beside ? PUCK_CELL.width : PUCK_CELL.height) + 14;
    return beside
      ? { kind, count, x: left - (out + 24) * scale, y: (top + bottom) / 2 + along * PUCK_CELL.height * scale, r, scale }
      : { kind, count, x: (left + right) / 2 + along * PUCK_CELL.width * scale, y: bottom + out * scale, r, scale };
  });
}

/** An open cluster by name, in rows with every other one set in: each name has room, on any shape of screen. */
function brickPlaces(nodes: GraphViewNode[], size: Size): Places {
  const cell = { width: 150, height: 58 };
  const across = Math.max(2, Math.ceil(Math.sqrt((nodes.length * size.width * cell.height) / (size.height * cell.width))));
  return new Map([...nodes].sort((a, b) => a.title.localeCompare(b.title)).map((node, i) => {
    const row = Math.floor(i / across);
    return [node.id, { x: ((i % across) + (row % 2) / 2) * cell.width, y: row * cell.height }];
  }));
}

/** The room a cluster takes, its two lines of text included. */
const puckSpot = (puck: Puck): Spot => ({ x: puck.x, y: puck.y + 14 * puck.scale, r: 54 * puck.scale });

/** A note takes its first tag's color, the rest their app's. Read inside a node's own `data-app`. */
const nodeInk = (meta: GraphViewNode): string =>
  meta.kind === "note" ? (meta.tagColor ?? "var(--color-muted-foreground)") : "var(--app-accent)";

const HALO = { paintOrder: "stroke", stroke: "var(--background)", strokeWidth: 3, strokeLinejoin: "round" } as const;

/** A note shows the icon it was given, a character or a drawing's name. The rest show their kind's. */
function NodeIcon({ meta, r }: { meta: GraphViewNode; r: number }) {
  if (meta.kind === "note" && meta.emoji) {
    if (isEmoji(meta.emoji)) {
      return <text textAnchor="middle" dominantBaseline="central" fontSize={r}>{meta.emoji}</text>;
    }
    const s = r * 1.5;
    return <image href={emojiSrc(meta.emoji)} x={-s / 2} y={-s / 2} width={s} height={s} />;
  }
  const Icon = REF_KIND_ICON[meta.kind];
  const size = r * 1.15;
  return <Icon x={-size / 2} y={-size / 2} size={size} color={nodeInk(meta)} strokeWidth={2.4} />;
}

type Placed = { meta: GraphViewNode; x: number; y: number; r: number };

function NodeMark({ node: { meta, x, y, r }, icon, selected }: { node: Placed; icon: boolean; selected: boolean }) {
  return (
    <g data-app={REF_KIND_APP[meta.kind]} transform={`translate(${x},${y})`}>
      <circle
        r={r}
        fill={icon ? `color-mix(in oklab, ${nodeInk(meta)} 14%, var(--background))` : nodeInk(meta)}
        stroke={selected ? "var(--foreground)" : nodeInk(meta)}
        strokeWidth={selected ? 2.5 : 1.5}
        vectorEffect={selected ? "non-scaling-stroke" : undefined}
      />
      {icon ? <NodeIcon meta={meta} r={r} /> : null}
    </g>
  );
}

/** Every node as a dot, and the lines in one path: cheap enough to draw a thousand while panning. */
const Dots = memo(function Dots({ nodes, lines }: { nodes: Placed[]; lines: string }) {
  return (
    <>
      <path d={lines} fill="none" stroke="color-mix(in oklab, var(--foreground) 26%, var(--background))" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
      {nodes.map(({ meta, x, y, r }) => (
        <circle key={meta.id} data-node={meta.id} data-app={REF_KIND_APP[meta.kind]} cx={x} cy={y} r={r} fill={nodeInk(meta)} />
      ))}
    </>
  );
});

function PuckMark({ puck: { kind, count, x, y, r, scale } }: { puck: Puck }) {
  const under = "color-mix(in oklab, var(--app-accent) 26%, var(--background))";
  const dots = Math.min(count, PUCK_DOTS);
  const dotR = Math.max(1.6, Math.min(4.2, ((r - 6) / Math.sqrt(dots)) * 0.62));
  return (
    <g data-puck={kind} data-app={REF_KIND_APP[kind]} transform={`translate(${x},${y}) scale(${scale})`}>
      <circle cx={6} cy={5} r={r} fill={under} />
      <circle cx={3} cy={2.5} r={r} fill={under} />
      <circle r={r} fill="var(--app-tint)" stroke="var(--app-accent)" strokeWidth={1.5} />
      {/* A dot for each item, up to a limit: how many, at a glance. */}
      {Array.from({ length: dots }, (_, i) => {
        const at = dots === 1 ? { x: 0, y: 0 } : sunflower(i, (r - 6) / Math.sqrt(dots));
        return <circle key={i} cx={at.x} cy={at.y} r={dotR} fill="var(--app-accent)" />;
      })}
      <text y={r + 20} textAnchor="middle" fontSize={15} fontWeight={700} fill="var(--foreground)" className="font-heading" style={HALO}>
        {REF_KIND_LABEL[kind]}
      </text>
      <text y={r + 36} textAnchor="middle" fontSize={12} fontWeight={500} fill="var(--color-muted-foreground)" style={HALO}>
        {count} not linked
      </text>
    </g>
  );
}

const linePath = (links: GraphLink[], places: Places): string =>
  links.map(({ source, target }) => {
    const a = places.get(source), b = places.get(target);
    return a && b ? `M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}` : "";
  }).join("");

/** Where each scene was last seen from. `fitted`: it shows everything, and goes on doing so as items change. */
const seenFrom = new Map<string, { camera: Camera; fitted: boolean; width: number }>();

type Hit = { id: string; kind: RefKind; puck?: boolean };
type Press = { x: number; y: number; camera: Camera; moved: boolean; hit: Hit | null; mouse: boolean; from?: { x: number; y: number } };

export function NotesGraphCanvas({
  nodes,
  links,
  clusters,
  open = null,
  onExpandCluster,
  onClear,
  size,
  insets = NO_INSETS,
  selectedId,
  onSelect,
  goTo = null,
  depth = 1,
  matches = null,
  variant = "full",
}: {
  nodes: GraphViewNode[];
  links: GraphLink[];
  /** The unlinked items, one disc per kind. */
  clusters?: GraphCluster[];
  /** The cluster whose items `nodes` are, or null for the linked ones. */
  open?: RefKind | null;
  onExpandCluster?: (kind: RefKind) => void;
  /** A tap on empty space. */
  onClear?: () => void;
  size: Size;
  insets?: Insets;
  selectedId: string | null;
  onSelect: (id: string, kind: RefKind) => void;
  /** Brings a node to the middle. A new object each time, so the same node can be asked for twice. */
  goTo?: { id: string } | null;
  depth?: number;
  /** The items being searched for: the rest fade. */
  matches?: ReadonlySet<string> | null;
  variant?: "full" | "mini";
}) {
  const mini = variant === "mini";
  const scene = open ?? "all";
  /** The camera a moment ago: see below. */
  const [view, setView] = useState<Camera | null>(null);

  // The space the graph was set out for. A keyboard makes the screen shorter for a
  // while; setting everything out again for that would lose the reader's place.
  const [frame, setFrame] = useState(size);
  if (size.width !== frame.width || size.height > frame.height) setFrame(size);

  const layout = useGraphLayout(open ? NO_NODES : nodes, links, frame, mini);
  const loosePlaces = useMemo<Places | null>(() => (open ? brickPlaces(nodes, frame) : null), [open, nodes, frame]);
  const places = loosePlaces ?? layout.places;
  const settled = loosePlaces ?? layout.settled;
  const isReady = open != null || layout.isReady;

  const radius = useCallback((node: GraphViewNode) => (mini ? MINI_RADIUS : open ? LOOSE_RADIUS : nodeRadius(node.degree)), [mini, open]);
  // In the small graph a node keeps its size on the screen, so its icon can be read however many there are.
  const unzoom = mini && view ? 1 / view.k : 1;
  const placed = useMemo<Placed[]>(
    () => nodes.flatMap((meta) => { const at = places.get(meta.id); return at ? [{ meta, ...at, r: radius(meta) * unzoom }] : []; }),
    [nodes, places, radius, unzoom],
  );
  const lines = useMemo(() => linePath(links, places), [links, places]);
  const adjacency = useMemo(() => buildAdjacency(links), [links]);

  // From the settled places, so that dragging a node moves no cluster and no camera.
  const { pucks, fit, bounds } = useMemo(() => {
    const named = nodes.length <= 40;
    const core = nodes.flatMap<Spot>((node) => {
      const at = settled.get(node.id);
      return at ? [{ ...at, r: radius(node), label: named ? labelWidth(node) : insets.right > 0 ? 110 : 0 }] : [];
    });
    const pucks = dockPucks(clusters ?? [], core, frame, insets);
    const spots = [...core, ...pucks.map(puckSpot)];
    return {
      pucks,
      fit: fitCamera(spots, frame, FIT_ZOOM, insets),
      bounds: {
        left: Math.min(...spots.map((s) => s.x)), right: Math.max(...spots.map((s) => s.x)),
        top: Math.min(...spots.map((s) => s.y)), bottom: Math.max(...spots.map((s) => s.y)),
      },
    };
  }, [nodes, settled, radius, clusters, frame, insets]);

  // ── Camera ───────────────────────────────────────────────────────────────
  // Written straight to the page, so a pan or a pinch renders nothing. `view`
  // follows a moment later and decides which icons and names to draw.
  const svgRef = useRef<SVGSVGElement | null>(null);
  const worldRef = useRef<SVGGElement | null>(null);
  const namesRef = useRef<SVGGElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<Camera>({ x: 0, y: 0, k: 1 });
  const fittedRef = useRef(true);
  const viewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tween = useRef<number | null>(null);
  const many = nodes.length > 300;
  const minZoom = Math.min(1, fit?.k ?? 1) * 0.6;

  const look = useCallback((next: Camera, now = false) => {
    const k = Math.max(minZoom, Math.min(MAX_ZOOM, next.k));
    // Some of the graph always stays in sight.
    const camera = {
      k,
      x: Math.max(60 - bounds.right * k, Math.min(size.width - 60 - bounds.left * k, next.x)),
      y: Math.max(60 - bounds.bottom * k, Math.min(size.height - 60 - bounds.top * k, next.y)),
    };
    cameraRef.current = camera;
    worldRef.current?.setAttribute("transform", `translate(${camera.x},${camera.y}) scale(${k})`);
    namesRef.current?.style.setProperty("--unzoom", String(1 / k));
    if (gridRef.current) {
      // The dots keep between 20 and 40 pixels apart at any zoom.
      const gap = 28 * 2 ** (Math.log2(k) - Math.round(Math.log2(k)));
      gridRef.current.style.backgroundSize = `${gap}px ${gap}px`;
      gridRef.current.style.backgroundPosition = `${camera.x}px ${camera.y}px`;
    }
    const show = () => {
      viewTimer.current = null;
      setView(cameraRef.current);
      if (!mini) seenFrom.set(scene, { camera: cameraRef.current, fitted: fittedRef.current, width: size.width });
    };
    // With many nodes, only once the finger rests.
    if (viewTimer.current && (now || many)) {
      clearTimeout(viewTimer.current);
      viewTimer.current = null;
    }
    if (now) show();
    else viewTimer.current ??= setTimeout(show, 120);
  }, [minZoom, bounds, size.width, size.height, mini, scene, many]);

  const halt = () => {
    if (tween.current != null) cancelAnimationFrame(tween.current);
    tween.current = null;
  };
  const glide = useCallback((target: Camera) => {
    halt();
    if (still()) return look(target, true);
    const from = cameraRef.current;
    const start = performance.now();
    const step = (time: number) => {
      const t = Math.max(0, Math.min(1, (time - start) / 280));
      const eased = 1 - (1 - t) ** 3;
      look({ x: from.x + (target.x - from.x) * eased, y: from.y + (target.y - from.y) * eased, k: from.k + (target.k - from.k) * eased }, t === 1);
      tween.current = t < 1 ? requestAnimationFrame(step) : null;
    };
    tween.current = requestAnimationFrame(step);
  }, [look]);
  useEffect(() => () => {
    halt();
    if (viewTimer.current) clearTimeout(viewTimer.current);
  }, []);

  const zoomAt = (px: number, py: number, factor: number): Camera => {
    const { x, y, k: was } = cameraRef.current;
    const k = Math.max(minZoom, Math.min(MAX_ZOOM, was * factor));
    return { k, x: px - (px - x) * (k / was), y: py - (py - y) * (k / was) };
  };

  // Shows a scene as it was left, or whole the first time; then keeps it whole
  // as items come and go, until the reader moves it.
  const shown = useRef<{ scene: string; width: number } | null>(null);
  useLayoutEffect(() => {
    if (!fit || !isReady) return;
    const before = shown.current;
    shown.current = { scene, width: frame.width };
    if (before?.scene !== scene) {
      halt();
      const last = mini ? undefined : seenFrom.get(scene);
      fittedRef.current = last?.fitted ?? true;
      look(last && !last.fitted ? { ...last.camera, x: last.camera.x + (frame.width - last.width) / 2 } : fit, true);
    } else if (fittedRef.current) glide(fit);
    else if (before.width !== frame.width) look({ ...cameraRef.current, x: cameraRef.current.x + (frame.width - before.width) / 2 }, true);
    // `look` and `glide` change with `fit`; what they do here depends on the rest alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, fit, frame.width, isReady]);

  const arrived = useRef<object | null>(null);
  useEffect(() => {
    if (!goTo || !isReady || arrived.current === goTo) return;
    const at = places.get(goTo.id);
    if (!at) return;
    arrived.current = goTo;
    fittedRef.current = false;
    const k = Math.max(cameraRef.current.k, 1.1);
    glide({ k, x: (size.width - insets.right) / 2 - at.x * k, y: (size.height - insets.bottom) * 0.42 - at.y * k });
  }, [goTo, isReady, places, size, insets, glide]);

  // ── What is lit, and what is named ───────────────────────────────────────
  const [hoverId, setHoverId] = useState<string | null>(null);
  const centre = mini ? hoverId : (selectedId ?? hoverId);
  const lit = useMemo<ReadonlySet<string> | null>(() => {
    if (!mini && !selectedId && matches) return matches;
    return centre ? new Set(neighborhood(centre, adjacency, depth).keys()) : null;
  }, [mini, selectedId, matches, centre, adjacency, depth]);
  const litLines = useMemo(() => (lit && centre ? linePath(links.filter((link) => lit.has(link.source) && lit.has(link.target)), places) : ""), [lit, centre, links, places]);

  const { iconed, labels } = useMemo(() => {
    if (!view) return { iconed: [], labels: [] };
    const inView = placed.filter(({ x, y, r }) => {
      const px = x * view.k + view.x, py = y * view.k + view.y, edge = r * view.k + 80;
      return px > -edge && px < size.width + edge && py > -edge && py < size.height + edge;
    });
    const first = (node: Placed) => (node.meta.id === centre || node.meta.id === selectedId ? 2 : lit?.has(node.meta.id) ? 1 : 0);
    const spots = inView
      .map((node) => ({ id: node.meta.id, x: node.x, y: node.y, r: node.r, label: labelWidth(node.meta), first: first(node), degree: node.meta.degree }))
      .sort((a, b) => b.first - a.first || b.degree - a.degree || (a.id < b.id ? -1 : 1));
    const sides = pickLabels(lit ? spots.filter((spot) => spot.first > 0) : spots, view, size, lit ? [] : pucks.map(puckSpot), inView.length > 40 ? (size.width * size.height) / 20000 : undefined);
    const labels = inView.flatMap((node) => { const side = sides.get(node.meta.id); return side ? [{ node, side }] : []; });
    return { iconed: inView.filter((node) => node.r * view.k >= ICON_RADIUS), labels };
  }, [view, placed, size, centre, selectedId, lit, pucks]);

  // ── Touch and mouse ──────────────────────────────────────────────────────
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const press = useRef<Press | null>(null);
  const pinch = useRef<{ gap: number; x: number; y: number; camera: Camera } | null>(null);

  const at = (event: React.PointerEvent | WheelEvent) => {
    const rect = svgRef.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  /** The nearest node or cluster under a point, or whose name is. A finger may miss by more than a mouse. */
  const hitAt = (x: number, y: number, mouse: boolean): Hit | null => {
    const camera = cameraRef.current;
    let best: Hit | null = null;
    let nearest = mouse ? 4 : 16;
    for (const node of placed) {
      const away = Math.hypot(node.x * camera.k + camera.x - x, node.y * camera.k + camera.y - y) - node.r * camera.k;
      if (away < nearest) {
        nearest = Math.max(away, 0) + away / 1000;
        best = { id: node.meta.id, kind: node.meta.kind };
      }
    }
    if (best && nearest < 4) return best;
    for (const { node, side } of labels) {
      const middle = node.x * camera.k + camera.x, py = node.y * camera.k + camera.y, r = node.r * camera.k + LABEL_GAP;
      const top = side === "below" ? py + r : py - r - LABEL_HEIGHT;
      if (Math.abs(x - middle) < labelWidth(node.meta) / 2 && y >= top && y <= top + LABEL_HEIGHT) return { id: node.meta.id, kind: node.meta.kind };
    }
    if (best) return best;
    for (const puck of pucks) {
      const spot = puckSpot(puck);
      if (Math.abs(spot.x * camera.k + camera.x - x) < spot.r * camera.k && Math.abs(spot.y * camera.k + camera.y - y) < spot.r * camera.k) return { id: puck.kind, kind: puck.kind, puck: true };
    }
    return null;
  };
  const beginPress = (point: { x: number; y: number }, hit: Hit | null, mouse: boolean, moved = false) => {
    press.current = { ...point, camera: cameraRef.current, moved, hit, mouse };
  };
  /** A drag that was not meant: the node goes back. */
  const undoDrag = () => {
    const held = press.current;
    if (held?.hit && held.from) layout.move(held.hit.id, held.from);
  };

  const onPointerDown = (event: React.PointerEvent) => {
    const point = at(event);
    halt();
    pointers.current.set(event.pointerId, point);
    svgRef.current?.setPointerCapture(event.pointerId);
    if (pointers.current.size === 1) {
      const mouse = event.pointerType === "mouse";
      beginPress(point, hitAt(point.x, point.y, mouse), mouse);
    } else if (pointers.current.size === 2) {
      undoDrag();
      press.current = null;
      const [a, b] = [...pointers.current.values()];
      pinch.current = { gap: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, camera: cameraRef.current };
    }
  };
  const onPointerMove = (event: React.PointerEvent) => {
    const point = at(event);
    if (!pointers.current.has(event.pointerId)) {
      if (event.pointerType === "mouse") {
        const hit = hitAt(point.x, point.y, true);
        setHoverId(hit && !hit.puck ? hit.id : null);
        if (svgRef.current) svgRef.current.style.cursor = hit ? "pointer" : "";
      }
      return;
    }
    pointers.current.set(event.pointerId, point);
    if (pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const { gap, x, y, camera } = pinch.current;
      const k = Math.max(minZoom, Math.min(MAX_ZOOM, (camera.k * Math.hypot(a.x - b.x, a.y - b.y)) / gap));
      fittedRef.current = false;
      look({ k, x: (a.x + b.x) / 2 - (x - camera.x) * (k / camera.k), y: (a.y + b.y) / 2 - (y - camera.y) * (k / camera.k) });
      return;
    }
    const held = press.current;
    if (!held) return;
    if (!held.moved && Math.hypot(point.x - held.x, point.y - held.y) <= TAP_SLOP) return;
    held.moved = true;
    const { hit, camera } = held;
    // A finger lands on a node more often than not, so on the full graph only a mouse drags one.
    if (hit && !hit.puck && !open && (held.mouse || mini)) {
      const node = layout.places.get(hit.id);
      if (!node) return;
      held.from ??= node;
      layout.move(hit.id, { x: (point.x - camera.x) / camera.k, y: (point.y - camera.y) / camera.k });
      return;
    }
    fittedRef.current = false;
    look({ k: camera.k, x: camera.x + point.x - held.x, y: camera.y + point.y - held.y });
  };
  const onPointerUp = (event: React.PointerEvent) => {
    pointers.current.delete(event.pointerId);
    if (pinch.current) {
      pinch.current = null;
      // The finger still down goes on panning from here.
      const [rest] = pointers.current.values();
      if (rest) beginPress(rest, null, false, true);
      return;
    }
    const held = press.current;
    press.current = null;
    if (!held || held.moved) return;
    if (!held.hit) onClear?.();
    else if (held.hit.puck) onExpandCluster?.(held.hit.kind);
    else {
      onSelect(held.hit.id, held.hit.kind);
      // Clear of the card that names it.
      const node = places.get(held.hit.id);
      const camera = cameraRef.current;
      const under = node ? node.y * camera.k + camera.y - (size.height - insets.bottom - 130) : 0;
      if (!mini && under > 0) {
        fittedRef.current = false;
        glide({ ...camera, y: camera.y - under });
      }
    }
  };
  // The browser took the touch, to scroll the page: nothing was dragged or pressed.
  const onPointerCancel = () => {
    undoDrag();
    pointers.current.clear();
    press.current = null;
    pinch.current = null;
  };

  // Not through React, whose wheel events can't stop the page from zooming too.
  const onWheel = useRef<(event: WheelEvent) => void>(() => {});
  useEffect(() => {
    onWheel.current = (event) => {
      event.preventDefault();
      halt();
      const { x, y } = at(event);
      fittedRef.current = false;
      // A trackpad's pinch arrives as many small steps, a wheel's notch as one of 100.
      const by = Math.max(-120, Math.min(120, event.deltaY * (event.deltaMode === 1 ? 33 : 1)));
      look(zoomAt(x, y, Math.exp(-by * (event.ctrlKey ? 0.01 : 0.0015))));
    };
  });
  useEffect(() => {
    const svg = svgRef.current;
    if (mini || !svg) return;
    const listen = (event: WheelEvent) => onWheel.current(event);
    svg.addEventListener("wheel", listen, { passive: false });
    return () => svg.removeEventListener("wheel", listen);
  }, [mini]);

  /** From the middle, or with no factor back to the whole graph. */
  const zoomBy = (factor: number | null) => {
    fittedRef.current = factor == null;
    if (factor == null) {
      if (fit) glide(fit);
    } else glide(zoomAt((size.width - insets.right) / 2, (size.height - insets.bottom) / 2, factor));
  };

  return (
    <div className="relative h-full w-full overflow-hidden">
      {mini ? null : <div ref={gridRef} aria-hidden className="absolute inset-0" style={{ backgroundImage: GRID }} />}
      {isReady || placed.length > 0 ? null : (
        <p className="skeleton-late absolute inset-x-0 top-[40%] text-center text-sm text-muted-foreground">Drawing the graph…</p>
      )}
      <svg
        ref={svgRef}
        role="img"
        aria-label={`Graph of ${nodes.length} ${nodes.length === 1 ? "item" : "items"}`}
        width={size.width}
        height={size.height}
        className={cn(
          "relative block h-full w-full cursor-grab select-none active:cursor-grabbing",
          // Set in a page that scrolls, the small graph leaves up and down to it.
          mini ? "touch-pan-y" : "touch-none",
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onPointerLeave={() => setHoverId(null)}
      >
        <g ref={worldRef} className="pointer-events-none">
          {view ? (
            <g key={scene} className="skeleton-late" style={{ animationDelay: "0s" }}>
              <g style={{ opacity: lit ? 0.18 : 1 }}>
                <Dots nodes={placed} lines={lines} />
                {iconed.map((node) => <NodeMark key={node.meta.id} node={node} icon selected={node.meta.id === selectedId} />)}
                {pucks.map((puck) => <PuckMark key={puck.kind} puck={puck} />)}
              </g>
              {lit ? (
                <g data-lit>
                  <path d={litLines} fill="none" stroke="var(--app-accent)" strokeWidth={1.8} vectorEffect="non-scaling-stroke" />
                  {placed.filter((node) => lit.has(node.meta.id)).map((node) => (
                    <NodeMark key={node.meta.id} node={node} icon={node.r * view.k >= ICON_RADIUS} selected={node.meta.id === selectedId} />
                  ))}
                </g>
              ) : null}
              {/* The zoom is undone on the names alone: set higher up, it would restyle every node. */}
              <g ref={namesRef} style={{ "--unzoom": 1 / view.k } as React.CSSProperties}>
                {labels.map(({ node: { meta, x, y, r }, side }) => (
                  <g key={meta.id} transform={`translate(${x},${side === "below" ? y + r : y - r})`}>
                    <text
                      y={side === "below" ? LABEL_GAP + 12 : -LABEL_GAP - 4}
                      textAnchor="middle"
                      fontSize={12}
                      fontWeight={600}
                      fill="var(--foreground)"
                      // Names stay the same size on the screen at any zoom.
                      style={{ ...HALO, transform: "scale(var(--unzoom))" }}
                    >
                      {graphLabel(meta.title)}
                    </text>
                  </g>
                ))}
              </g>
            </g>
          ) : null}
        </g>
      </svg>

      {mini ? null : (
        <div className={cn(GRAPH_FLOAT, "right-3 bottom-2.5 flex h-11 items-center rounded-full sm:right-6 sm:bottom-4")}>
          {([["Zoom out", Minus, 0.7], ["Show everything", Maximize2, null], ["Zoom in", Plus, 1.43]] as const).map(([label, Icon, factor]) => (
            <button
              key={label}
              type="button"
              aria-label={label}
              title={label}
              onClick={() => zoomBy(factor)}
              className="grid size-11 place-items-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Icon className="size-[18px]" aria-hidden />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const NO_NODES: GraphViewNode[] = [];

/** Faint dots that move with the graph, so a pan shows even over empty space. */
const GRID = "radial-gradient(circle at 1px 1px, color-mix(in oklab, var(--foreground) 9%, transparent) 1px, transparent 0)";
