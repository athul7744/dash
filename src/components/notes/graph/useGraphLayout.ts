"use client";

import { useEffect, useState } from "react";
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from "d3-force";

import type { GraphLink, Size } from "@/lib/notes/graph";
import type { GraphViewNode } from "@/hooks/use-note-graph";

export type SimNode = SimulationNodeDatum & Pick<GraphViewNode, "id" | "title" | "degree">;
type Place = { x: number; y: number };
export type Places = ReadonlyMap<string, Place>;

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** Point `index` of a sunflower: even spacing from the middle out, at any count. */
export function sunflower(index: number, spacing: number): Place {
  const r = spacing * Math.sqrt(index + 0.5);
  return { x: Math.cos(index * GOLDEN) * r, y: Math.sin(index * GOLDEN) * r };
}

/** Items with many links read larger. */
export function nodeRadius(degree: number): number {
  return 6 + Math.min(degree, 10) * 2.1;
}

/** A name on the graph, cut to what fits. */
export function graphLabel(title: string): string {
  return title.length > 22 ? `${title.slice(0, 21).trimEnd()}…` : title;
}

/** A name's width at 12px, guessed from its letters. Chinese, Japanese and Korean ones are wider. */
export function labelWidth(node: Pick<GraphViewNode, "title">): number {
  let width = 8;
  for (const letter of graphLabel(node.title)) width += letter > "⺀" ? 12.5 : 7;
  return Math.max(36, width);
}

const LABELED_HEIGHT = 48;

/** Moves nodes apart until no name lies over another node or its name. */
export function forceLabels() {
  let nodes: SimNode[] = [];
  let widths: number[] = [];
  // Runs on every tick, so it makes nothing and measures no name twice.
  const force = () => {
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const dx = b.x! - a.x!;
        const dy = b.y! - a.y!;
        const overX = (widths[i] + widths[j]) / 2 - Math.abs(dx);
        const overY = LABELED_HEIGHT - Math.abs(dy);
        if (overX <= 0 || overY <= 0) continue;
        // Whichever way is shorter. Up or down for names side by side, as a rule.
        const axis = overY <= overX ? "y" : "x";
        const push = (Math.min(overX, overY) / 2) * ((axis === "y" ? dy : dx) < 0 ? -1 : 1);
        a[axis]! -= push;
        b[axis]! += push;
      }
    }
  };
  force.initialize = (given: SimNode[]) => {
    nodes = given;
    widths = given.map(labelWidth);
  };
  return force;
}

/** Up to this many, every name has its own room. Past it only some names are drawn. */
const ALL_NAMED = 40;
/** How long the layout may hold the page at a time, in ms. */
const SLICE = 24;

/** The full graph's places, kept while the app is open: an item is where you last saw it. */
const kept = new Map<string, Place>();

/**
 * Finds a place for each node with d3's forces. The work is cut into short
 * slices so the page stays alive, and nothing is drawn until it is done: the
 * graph never moves by itself. Nodes that have a place keep it, unless so many
 * are new that the whole needs another shape.
 */
export function useGraphLayout(nodes: GraphViewNode[], links: GraphLink[], size: Size, own: boolean) {
  // `settled` is the last layout, before anything was dragged.
  const [layout, setLayout] = useState<{ places: Places; settled: Places }>(() => {
    const places = own ? new Map<string, Place>() : new Map(kept);
    return { places, settled: places };
  });
  const { places } = layout;
  const isReady = nodes.every((node) => places.has(node.id));

  useEffect(() => {
    if (isReady) return;
    const known = nodes.filter((node) => places.has(node.id)).length;
    const few = known >= nodes.length * 0.8;
    const linked = new Map<string, string[]>();
    for (const { source, target } of links) {
      linked.set(source, [...(linked.get(source) ?? []), target]);
      linked.set(target, [...(linked.get(target) ?? []), source]);
    }

    // The most linked first, so the rest can start beside them. By id after that:
    // the same items then make the same graph every time.
    const placed = new Map(places);
    const sim: SimNode[] = [...nodes]
      .sort((a, b) => b.degree - a.degree || (a.id < b.id ? -1 : 1))
      .map(({ id, title, degree }, index) => {
        const at = placed.get(id);
        if (at) return { id, title, degree, ...at, ...(few ? { fx: at.x, fy: at.y } : {}) };
        const beside = linked.get(id)?.map((other) => placed.get(other)).find(Boolean);
        const turn = sunflower(index, 1);
        const length = Math.hypot(turn.x, turn.y);
        const start = beside ? { x: beside.x + (turn.x / length) * 45, y: beside.y + (turn.y / length) * 45 } : sunflower(index, 30);
        placed.set(id, start);
        return { id, title, degree, ...start };
      });

    // Gathered to the shape of the screen: taller on a phone, wider on a desktop.
    const shape = Math.sqrt(Math.max(0.5, Math.min(2, size.height / size.width || 1)));
    const isSmall = nodes.length <= ALL_NAMED;
    const ticks = nodes.length > 300 ? 100 : 300;
    const simulation = forceSimulation(sim)
      .force("charge", forceManyBody().strength(-190).distanceMax(420).theta(1.1))
      .force("link", forceLink<SimNode, SimulationLinkDatum<SimNode>>(links.map(({ source, target }) => ({ source, target }))).id((node) => node.id).distance(own ? 90 : 58))
      .force("x", forceX<SimNode>(0).strength(0.075 * shape))
      .force("y", forceY<SimNode>(0).strength(0.075 / shape))
      .force("collide", forceCollide<SimNode>((node) => nodeRadius(node.degree) + (isSmall ? 20 : 6)))
      .force("labels", own && isSmall ? forceLabels() : null)
      .velocityDecay(0.35)
      .alphaDecay(1 - 0.001 ** (1 / ticks))
      .stop();

    let left = ticks;
    let timer = setTimeout(function work() {
      const until = performance.now() + SLICE;
      while (left > 0 && performance.now() < until) {
        simulation.tick();
        left--;
      }
      if (left > 0) {
        timer = setTimeout(work);
        return;
      }
      const done = new Map(places);
      for (const node of sim) done.set(node.id, { x: node.x!, y: node.y! });
      if (!own) for (const [id, at] of done) kept.set(id, at);
      setLayout({ places: done, settled: done });
    });
    return () => clearTimeout(timer);
  }, [isReady, nodes, links, places, size.width, size.height, own]);

  return {
    ...layout,
    isReady,
    move: (id: string, at: Place) => {
      if (!own) kept.set(id, at);
      setLayout((current) => ({ ...current, places: new Map(current.places).set(id, at) }));
    },
  };
}
