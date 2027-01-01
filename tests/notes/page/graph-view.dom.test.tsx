/// <reference types="vitest/globals" />

/** The graph screen: finding an item, its card, what is left out, and coming back to it. */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const data = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const canvas = vi.hoisted(() => ({ props: {} as Record<string, unknown> }));
vi.mock("@/hooks/use-note-graph", () => ({ useNoteGraph: () => data.current }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: ({ children }: { children: React.ReactNode }) => <header>{children}</header> }));
vi.mock("@/components/notes/graph/NotesGraphCanvas", () => ({ NotesGraphCanvas: (props: Record<string, unknown>) => { canvas.props = props; return <div>canvas</div>; } }));

import { NotesGraphView } from "@/components/notes/graph/NotesGraphView";

const item = (id: string, kind: string, title: string, degree: number) => ({ id, kind, title, degree, emoji: null, tagColor: null, tagId: null });
const FULL = {
  nodes: [item("n1", "note", "Coast walk", 2), item("n2", "note", "Boat list", 1), item("t1", "task", "Buy rope", 1)],
  links: [{ source: "n1", target: "n2", weight: 1 }, { source: "n1", target: "t1", weight: 1 }],
  clusters: [{ kind: "quote", count: 1, nodes: [item("q1", "quote", "Little by little", 0)] }],
  tags: [], noteClusterTags: [], isLoading: false,
};

beforeAll(() => {
  globalThis.ResizeObserver = class {
    constructor(private readonly report: ResizeObserverCallback) {}
    observe() { this.report([{ contentRect: { width: 400, height: 600 } } as ResizeObserverEntry], this as unknown as ResizeObserver); }
    disconnect() {}
    unobserve() {}
  };
});
beforeEach(() => { data.current = FULL; });
afterEach(cleanup);

const type = (value: string) => fireEvent.change(screen.getByRole("searchbox"), { target: { value } });
const shown = () => (canvas.props.nodes as { id: string }[]).map((node) => node.id);

describe("NotesGraphView", () => {
  it("names a tapped item on a card, and opens it from there", () => {
    const onOpenPage = vi.fn();
    render(<NotesGraphView onOpenPage={onOpenPage} />);
    act(() => (canvas.props.onSelect as (id: string, kind: string) => void)("n1", "note"));
    expect(onOpenPage).not.toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Chosen item" }).textContent).toContain("Coast walk2 links");
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(onOpenPage).toHaveBeenCalledWith("n1");

    // Back from the note: the same item is still chosen.
    cleanup();
    render(<NotesGraphView onOpenPage={onOpenPage} />);
    expect(canvas.props.selectedId).toBe("n1");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(canvas.props.selectedId).toBeNull();
  });

  it("finds an item, in a cluster too", () => {
    render(<NotesGraphView onOpenPage={vi.fn()} />);
    type("boat");
    expect([...(canvas.props.matches as Set<string>)]).toEqual(["n2"]);
    fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Enter" });
    expect(canvas.props).toMatchObject({ selectedId: "n2", goTo: { id: "n2" }, matches: null });
    type("little");
    fireEvent.click(screen.getByRole("button", { name: "Little by little" }));
    expect(canvas.props).toMatchObject({ open: "quote", selectedId: "q1", goTo: { id: "q1" } });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(canvas.props.open).toBeUndefined();
    // The phone's own Back sends Escape to whatever says it closes.
    act(() => (canvas.props.onExpandCluster as (kind: string) => void)("quote"));
    expect(canvas.props.open).toBe("quote");
    fireEvent.keyDown(document.querySelector("[data-closes-on-back]")!, { key: "Escape" });
    expect(canvas.props.open).toBeUndefined();
    expect(document.querySelector("[data-closes-on-back]")).toBeNull();
    type("zzz");
    expect(screen.getByText("Nothing found")).toBeTruthy();
    type("");
  });

  it("leaves an app out with its links, and brings it all back", () => {
    render(<NotesGraphView onOpenPage={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /^Tasks/ }));
    expect(shown()).toEqual(["n1", "n2"]);
    expect(canvas.props.links).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /^Notes/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Quotes/ }));
    fireEvent.click(screen.getByRole("button", { name: "Show everything" }));
    expect(shown()).toEqual(["n1", "n2", "t1"]);
  });

  it("says what to do when there is nothing, or nothing linked", () => {
    data.current = { ...FULL, nodes: [], links: [] };
    render(<NotesGraphView onOpenPage={vi.fn()} />);
    expect(screen.getByText("No links yet. Type [[ to add one")).toBeTruthy();
    cleanup();
    data.current = { ...FULL, nodes: [], links: [], clusters: [] };
    render(<NotesGraphView onOpenPage={vi.fn()} />);
    expect(screen.getByText(/^Nothing here yet/)).toBeTruthy();
  });
});
