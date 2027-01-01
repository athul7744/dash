/// <reference types="vitest/globals" />

/** The graph's controls: every one runs, on a desktop's row and in a phone's sheet. */

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));

import { GraphControls } from "@/components/notes/graph/GraphControls";

afterEach(cleanup);

function controls(focused = false) {
  const props = {
    searchQuery: "",
    onSearchChange: vi.fn(),
    focused,
    onCollapse: vi.fn(),
    onSearchEnter: vi.fn(),
    apps: [{ id: "note", name: "Notes", count: 4 }, { id: "task", name: "Tasks", count: 2 }],
    tags: [{ id: "t1", name: "walks", color: "green", count: 3 }, { id: "no-tag", name: "No tag", color: "grey", count: 1 }],
    hidden: new Set(["t1"]),
    onToggle: vi.fn(),
    showLoose: true,
    onToggleLoose: vi.fn(),
    depth: 1,
    onDepthChange: vi.fn(),
  };
  render(<GraphControls {...props} />);
  return props;
}

describe("GraphControls", () => {
  it("leads back out of an open cluster", () => {
    const props = controls(true);
    expect(screen.getByRole("searchbox", { name: "Find one of these" })).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(props.onCollapse).toHaveBeenCalledOnce();
  });

  it("searches, and sets each option from the phone's sheet", async () => {
    const props = controls();
    fireEvent.change(screen.getByRole("searchbox", { name: "Find an item" }), { target: { value: "coast" } });
    expect(props.onSearchChange).toHaveBeenCalledWith("coast");
    fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Enter" });
    expect(props.onSearchEnter).toHaveBeenCalledOnce();
    // It says so when something is left out.
    fireEvent.click(screen.getByRole("button", { name: "Graph options, some items are hidden" }));
    const sheet = within(await screen.findByRole("dialog"));
    fireEvent.click(sheet.getByRole("switch", { name: "Items with no links" }));
    fireEvent.click(within(sheet.getByRole("group", { name: "Links away" })).getByRole("button", { name: "3" }));
    const tag = sheet.getByRole("button", { name: /walks/ });
    expect(tag.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(tag);
    fireEvent.click(sheet.getByRole("button", { name: /Tasks/ }));
    expect(props.onToggleLoose).toHaveBeenCalledOnce();
    expect(props.onDepthChange).toHaveBeenCalledWith(3);
    expect(props.onToggle.mock.calls).toEqual([["t1"], ["task"]]);
  });
});
