/// <reference types="vitest/globals" />

/** The block menu and a query's settings: what they show, and what a press does. */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/powersync/db", () => ({ db: {} }));

import { BlockContextMenuContent } from "@/components/notes/BlockContextMenu";
import { getMoveOptions } from "@/components/notes/block-context-menu-options";
import { FilterChip, describeFilterValue } from "@/components/notes/QueryBlockFilters";
import type { PropertyDefinitionRow } from "@/hooks/use-property-definitions";
import type { QueryFilterCondition } from "@/lib/notes/query-block";

afterEach(cleanup);

describe("the block menu", () => {
  const show = (over: Partial<React.ComponentProps<typeof BlockContextMenuContent>> = {}) => {
    const onAction = vi.fn(), onTextStyle = vi.fn();
    render(<BlockContextMenuContent textStyle="heading-2" style={{ color: "blue" }} moves={getMoveOptions({ canMoveUp: true })} onAction={onAction} onTextStyle={onTextStyle} {...over} />);
    return { onAction, onTextStyle };
  };

  it("names every action, marks what the line is, and turns it into another", () => {
    const { onAction, onTextStyle } = show();
    for (const name of ["Style", "Add above", "Add below", "Move up", "Move down", "Indent", "Outdent", "Delete"]) expect(screen.getByText(name)).toBeTruthy();
    expect(screen.getByRole("menuitemradio", { name: "Heading 2" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Text" }));
    expect(onTextStyle).toHaveBeenCalledWith("paragraph");
    fireEvent.click(screen.getByText("Move down"));
    expect(onAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Move up"));
    expect(onAction).toHaveBeenCalledWith("move-up");
  });

  it("offers no text styles for a block that is not text", () => {
    show({ textStyle: null });
    expect(screen.queryByText("Turn into")).toBeNull();
  });
});

describe("a query's filter", () => {
  const definitions = [{ id: "status", name: "Status", type: "select", config: JSON.stringify({ options: ["Idea", "Done"] }) }] as PropertyDefinitionRow[];
  const show = (filter: QueryFilterCondition) => {
    const onChange = vi.fn(), onRemove = vi.fn();
    render(<FilterChip filter={filter} definitions={definitions} allTags={[]} onChange={onChange} onRemove={onRemove} />);
    return { onChange, onRemove };
  };

  it("holds several options under 'is any of', and stays open for them", () => {
    const { onChange } = show({ propertyId: "status", operator: "is_any", value: ["Idea"] });
    fireEvent.click(screen.getByRole("button", { name: "Filter: Status is any of Idea" }));
    fireEvent.click(screen.getByRole("button", { name: "Status: options" }));
    fireEvent.click(screen.getByRole("option", { name: "Done" }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ value: ["Idea", "Done"] }));
    expect(screen.getByRole("option", { name: "Idea" })).toBeTruthy();
  });

  it("says in the chip what it does, or that it needs more", () => {
    const say = (filter: QueryFilterCondition) => describeFilterValue(filter, definitions, [{ id: "t1", name: "Travel" }, { id: "t2", name: "Home" }]);
    expect(say({ propertyId: "__tags__", operator: "is_any", value: ["t1", "t2"] })).toBe("Travel, Home");
    expect(say({ propertyId: "__created_at__", operator: "is_within", value: "1w" })).toBe("1 week");
    expect(say({ propertyId: "__created_at__", operator: "is_after", value: "2026-12-01" })).toBe("Dec 1, 2026");
    show({ propertyId: "__title__", operator: "contains", value: "" });
    expect(screen.getByRole("button", { name: "Filter: Title contains nothing yet" })).toBeTruthy();
  });

  it("names the button that removes it", () => {
    const { onRemove } = show({ propertyId: "__title__", operator: "contains", value: "sea" });
    fireEvent.click(screen.getByRole("button", { name: "Remove the filter on Title" }));
    expect(onRemove).toHaveBeenCalled();
  });
});
