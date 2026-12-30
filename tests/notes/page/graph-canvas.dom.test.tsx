/// <reference types="vitest/globals" />

/** The graph under a finger and a mouse: what a tap, a drag, a pinch and a page scroll each do. */

import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";

import { NotesGraphCanvas } from "@/components/notes/graph/NotesGraphCanvas";
import type { GraphViewNode } from "@/hooks/use-note-graph";

beforeAll(() => {
  Element.prototype.setPointerCapture = () => {};
  // No gliding: each move lands at once.
  window.matchMedia = ((query: string) => ({ matches: query.includes("reduced-motion"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

const node = (id: string, degree = 1) => ({ id, kind: "note", title: `Note ${id}`, degree, emoji: null, tagColor: null, tagId: null }) as GraphViewNode;
const NODES = [node("a", 2), node("b"), node("c"), node("d"), node("e")];
const LINKS = [{ source: "a", target: "b", weight: 1 }, { source: "a", target: "c", weight: 1 }, { source: "d", target: "e", weight: 1 }];
const CLUSTERS = [{ kind: "task" as const, count: 3, nodes: [] }];
const SIZE = { width: 400, height: 600 };

async function graph(props: Partial<Parameters<typeof NotesGraphCanvas>[0]> = {}) {
  const calls = { onSelect: vi.fn(), onClear: vi.fn(), onExpandCluster: vi.fn() };
  const all = { nodes: NODES, links: LINKS, size: SIZE, selectedId: null, ...calls, ...props };
  const { container, rerender } = render(<NotesGraphCanvas {...all} />);
  await waitFor(() => expect(container.querySelectorAll("[data-node]")).toHaveLength(all.nodes.length));
  const svg = container.querySelector<SVGSVGElement>("svg[role=img]")!;
  const camera = () => {
    const [x, y, k] = svg.querySelector("g")!.getAttribute("transform")!.match(/-?[\d.]+(e-?\d+)?/g)!.map(Number);
    return { x, y, k };
  };
  /** Where a node is on the screen. */
  const at = (id: string) => {
    const dot = container.querySelector(`[data-node="${id}"]`)!;
    const { x, y, k } = camera();
    return { clientX: Number(dot.getAttribute("cx")) * k + x, clientY: Number(dot.getAttribute("cy")) * k + y };
  };
  return { ...calls, svg, camera, at, container, rerender: (next: object) => rerender(<NotesGraphCanvas {...all} {...next} />) };
}
const finger = (at: { clientX: number; clientY: number }, pointerId = 1) => ({ ...at, pointerId, pointerType: "touch" });
const by = (at: { clientX: number; clientY: number }, x: number, y: number) => ({ clientX: at.clientX + x, clientY: at.clientY + y });

describe("NotesGraphCanvas", () => {
  it("shows every node inside the screen", async () => {
    const { at } = await graph();
    for (const { id } of NODES) {
      const { clientX, clientY } = at(id);
      expect(clientX).toBeGreaterThan(0);
      expect(clientX).toBeLessThan(SIZE.width);
      expect(clientY).toBeGreaterThan(0);
      expect(clientY).toBeLessThan(SIZE.height);
    }
  });

  it("chooses a node on a tap that lands near it, and clears on empty space", async () => {
    const { svg, at, onSelect, onClear } = await graph();
    fireEvent.pointerDown(svg, finger(by(at("b"), 14, 0)));
    fireEvent.pointerUp(svg, finger(by(at("b"), 14, 0)));
    expect(onSelect).toHaveBeenCalledWith("b", "note");
    fireEvent.pointerDown(svg, finger({ clientX: 1, clientY: 1 }));
    fireEvent.pointerUp(svg, finger({ clientX: 1, clientY: 1 }));
    expect(onClear).toHaveBeenCalledOnce();
  });

  it("lights the chosen node and what it links to", async () => {
    const { container } = await graph({ selectedId: "a" });
    const names = [...container.querySelectorAll("text")].map((text) => text.textContent);
    expect(container.querySelectorAll("[data-lit] [data-app]")).toHaveLength(3);
    expect(names).toContain("Note a");
    expect(names).not.toContain("Note d");
  });

  it("pans when a finger drags from a node, and moves the node under a mouse", async () => {
    const { svg, at, camera, onSelect } = await graph();
    const from = at("b"), before = camera();
    fireEvent.pointerDown(svg, finger(from));
    fireEvent.pointerMove(svg, finger(by(from, 30, 20)));
    fireEvent.pointerUp(svg, finger(by(from, 30, 20)));
    expect(camera().x).toBeCloseTo(before.x + 30);
    expect(camera().y).toBeCloseTo(before.y + 20);

    const start = at("b"), held = camera();
    const mouse = (point: typeof start) => ({ ...point, pointerId: 1, pointerType: "mouse" });
    fireEvent.pointerDown(svg, mouse(start));
    fireEvent.pointerMove(svg, mouse(by(start, 25, 0)));
    fireEvent.pointerUp(svg, mouse(by(start, 25, 0)));
    expect(at("b").clientX).toBeCloseTo(start.clientX + 25);
    expect(camera()).toEqual(held);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("zooms around two fingers", async () => {
    const { svg, camera, onSelect } = await graph();
    const before = camera();
    fireEvent.pointerDown(svg, finger({ clientX: 150, clientY: 300 }, 1));
    fireEvent.pointerDown(svg, finger({ clientX: 250, clientY: 300 }, 2));
    fireEvent.pointerMove(svg, finger({ clientX: 160, clientY: 300 }, 1));
    fireEvent.pointerMove(svg, finger({ clientX: 240, clientY: 300 }, 2));
    fireEvent.pointerUp(svg, finger({ clientX: 240, clientY: 300 }, 2));
    fireEvent.pointerUp(svg, finger({ clientX: 160, clientY: 300 }, 1));
    const after = camera();
    expect(after.k / before.k).toBeCloseTo(0.8);
    // What lay between the fingers still does.
    expect((200 - after.x) / after.k).toBeCloseTo((200 - before.x) / before.k);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("opens a cluster, which stands clear of the linked nodes", async () => {
    const { svg, at, camera, container, onExpandCluster } = await graph({ clusters: CLUSTERS });
    const [x, y] = container.querySelector("[data-puck]")!.getAttribute("transform")!.match(/-?[\d.]+/g)!.map(Number);
    const view = camera();
    const point = { clientX: x * view.k + view.x, clientY: y * view.k + view.y };
    for (const { id } of NODES) expect(point.clientY - at(id).clientY).toBeGreaterThan(30);
    fireEvent.pointerDown(svg, finger(point));
    fireEvent.pointerUp(svg, finger(point));
    expect(onExpandCluster).toHaveBeenCalledWith("task");
  });

  it("brings a found node to the middle", async () => {
    const { at, rerender } = await graph();
    rerender({ goTo: { id: "e" } });
    await waitFor(() => expect(at("e").clientX).toBeCloseTo(SIZE.width / 2));
  });

  it("is where it was when the screen comes back", async () => {
    const first = await graph();
    fireEvent.pointerDown(first.svg, finger({ clientX: 5, clientY: 5 }));
    fireEvent.pointerMove(first.svg, finger({ clientX: 45, clientY: 35 }));
    fireEvent.pointerUp(first.svg, finger({ clientX: 45, clientY: 35 }));
    const place = first.at("a"), camera = first.camera();
    await new Promise((done) => setTimeout(done, 150));
    cleanup();
    const second = await graph();
    expect(second.camera()).toEqual(camera);
    expect(second.at("a")).toEqual(place);
  });

  it("puts a node back when the browser takes the touch to scroll the page", async () => {
    const { svg, at, camera, onSelect } = await graph({ variant: "mini" });
    const from = at("b"), before = camera();
    fireEvent.pointerDown(svg, finger(from));
    fireEvent.pointerMove(svg, finger(by(from, 20, 0)));
    expect(at("b").clientX).toBeCloseTo(from.clientX + 20);
    fireEvent.pointerCancel(svg, finger(from));
    fireEvent.pointerMove(svg, finger(by(from, 60, 0)));
    expect(at("b")).toEqual(from);
    expect(camera()).toEqual(before);
    expect(onSelect).not.toHaveBeenCalled();
  });
});
