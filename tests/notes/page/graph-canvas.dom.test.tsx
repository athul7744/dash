/// <reference types="vitest/globals" />

/** A touch on the small graph that turns into a page scroll leaves no trace on it. */

import { cleanup, fireEvent, render } from "@testing-library/react";

const sim = vi.hoisted(() => ({ onDragStart: vi.fn(), onDrag: vi.fn(), onDragEnd: vi.fn(), unpin: vi.fn() }));
vi.mock("@/components/notes/graph/useForceSimulation", async (original) => ({
  ...(await original<object>()),
  useForceSimulation: (nodes: object[]) => ({ nodes: nodes.map((node) => ({ ...node, x: 10, y: 10 })), links: [], ...sim }),
}));

import { NotesGraphCanvas } from "@/components/notes/graph/NotesGraphCanvas";
import type { GraphViewNode } from "@/hooks/use-note-graph";

beforeAll(() => {
  Element.prototype.setPointerCapture = () => {};
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const NODE = { id: "a", kind: "note", title: "A", degree: 1, emoji: null, tagColor: null } as unknown as GraphViewNode;

function graph() {
  const onSelect = vi.fn();
  const { container } = render(<NotesGraphCanvas nodes={[NODE]} links={[]} size={{ width: 300, height: 200 }} selectedId={null} onSelect={onSelect} variant="mini" />);
  return { onSelect, svg: container.querySelector("svg")!, node: container.querySelector("[data-node]")! };
}

describe("NotesGraphCanvas", () => {
  it("lets go of a node when the browser takes the touch to scroll", () => {
    const { node, onSelect } = graph();
    fireEvent.pointerDown(node, { clientX: 10, clientY: 10 });
    fireEvent.pointerCancel(node);
    expect(sim.onDragEnd).toHaveBeenCalledOnce();
    expect(sim.unpin).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("stops moving the view too", () => {
    const { svg } = graph();
    const view = () => svg.querySelector("g")!.getAttribute("transform");
    fireEvent.pointerDown(svg, { clientX: 10, clientY: 10 });
    fireEvent.pointerCancel(svg);
    const before = view();
    fireEvent.pointerMove(svg, { clientX: 90, clientY: 90 });
    expect(view()).toBe(before);
  });
});
