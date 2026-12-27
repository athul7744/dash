/// <reference types="vitest/globals" />

/** The graph's controls: every one runs, on a desktop's row and in a phone's sheet. */

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { GraphControls } from "@/components/notes/graph/GraphControls";

afterEach(cleanup);

function controls(focused = false) {
  const props = {
    searchQuery: "",
    onSearchChange: vi.fn(),
    focused,
    onCollapse: vi.fn(),
    tags: [{ id: "t1", name: "walks", color: "green", cssColor: "green", count: 3 }],
    hiddenTagIds: new Set(["t1"]),
    onToggleTag: vi.fn(),
    hideClusters: false,
    onToggleClusters: vi.fn(),
    showEntities: true,
    onToggleEntities: vi.fn(),
    depth: 1,
    onDepthChange: vi.fn(),
  };
  render(<GraphControls {...props} />);
  return props;
}

describe("GraphControls", () => {
  it("leads back out of an open cluster", () => {
    const props = controls(true);
    expect(screen.getByRole("searchbox", { name: "Search this cluster" })).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back to graph" }));
    expect(props.onCollapse).toHaveBeenCalledOnce();
  });

  it("searches, and sets each option from the phone's sheet", async () => {
    const props = controls();
    fireEvent.change(screen.getByRole("searchbox", { name: "Find a node" }), { target: { value: "coast" } });
    expect(props.onSearchChange).toHaveBeenCalledWith("coast");
    fireEvent.click(screen.getByRole("button", { name: "Graph options" }));
    const sheet = within(await screen.findByRole("dialog"));
    fireEvent.click(sheet.getByRole("switch", { name: "Hide clusters" }));
    fireEvent.click(sheet.getByRole("switch", { name: /other apps/i }));
    fireEvent.click(within(sheet.getByRole("group", { name: "Neighbour depth" })).getByRole("button", { name: "3" }));
    const tag = sheet.getByRole("button", { name: /walks/ });
    expect(tag.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(tag);
    expect(props.onToggleClusters).toHaveBeenCalledOnce();
    expect(props.onToggleEntities).toHaveBeenCalledOnce();
    expect(props.onDepthChange).toHaveBeenCalledWith(3);
    expect(props.onToggleTag).toHaveBeenCalledWith("t1");
  });
});
