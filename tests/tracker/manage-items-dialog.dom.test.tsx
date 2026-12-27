import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Timer } from "lucide-react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ManageNamedColorItemsDialog } from "@/components/ManageNamedColorItemsDialog";
import { ITEM_COLORS } from "@/lib/shared/item-colors";
import { getActivityDotClass } from "@/lib/tracker/activities";

const onCreate = vi.fn(async () => {});
const onDelete = vi.fn(async () => {});
const onUpdateColor = vi.fn();
const onRename = vi.fn();

const ITEMS = [
  { id: "a", name: "Sleep", color: "slate", category: "sleep" },
  { id: "b", name: "Work", color: "indigo", category: "work" },
];

const show = () =>
  render(
    <ManageNamedColorItemsDialog
      open
      hideTrigger
      title="Activities"
      createLabel="New activity"
      emptyLabel="No activities yet."
      existingLabel="Yours"
      placeholder="Name"
      itemTypeLabel="activity"
      colors={ITEM_COLORS}
      defaultColor="teal"
      items={ITEMS}
      trigger={{ icon: Timer, label: "Activities" }}
      getDotClass={getActivityDotClass}
      getItemClass={() => ""}
      onCreate={onCreate}
      onDelete={onDelete}
      onUpdateColor={onUpdateColor}
      onRename={onRename}
      categoryOptions={[{ value: "sleep", label: "Sleep" }, { value: "work", label: "Work" }]}
      onUpdateCategory={vi.fn()}
    />,
  );

beforeEach(() => vi.clearAllMocks());

describe("the activities and moods sheet", () => {
  it("adds one in the colour picked, and shows it at once", () => {
    show();
    expect(screen.getAllByRole("button", { name: /^Select activity color/ })).toHaveLength(ITEM_COLORS.length);
    fireEvent.click(screen.getByRole("button", { name: "Select activity color rose" }));
    fireEvent.change(screen.getByLabelText("New activity"), { target: { value: "  Reading " } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ name: "Reading", color: "rose", category: "sleep" }));
    expect(screen.getByLabelText<HTMLInputElement>("Rename Reading").value).toBe("Reading");
  });

  it("renames in place on Enter, and Escape puts the name back", () => {
    show();
    const name = screen.getByLabelText<HTMLInputElement>("Rename Work");
    name.focus();
    fireEvent.change(name, { target: { value: "Deep work" } });
    fireEvent.keyDown(name, { key: "Enter" });
    expect(onRename).toHaveBeenCalledWith("b", "Deep work");

    const sleep = screen.getByLabelText<HTMLInputElement>("Rename Sleep");
    fireEvent.focus(sleep);
    fireEvent.change(sleep, { target: { value: "" } });
    fireEvent.blur(sleep);
    expect(sleep.value).toBe("Sleep");
    expect(onRename).toHaveBeenCalledTimes(1);
  });

  it("asks before deleting, from a button that says what it deletes", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Delete Work" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith("b"));
  });

  it("recolours from the dot", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Change Work color (indigo)" }));
    fireEvent.click(await screen.findByRole("button", { name: "Set Work color to lime" }));
    expect(onUpdateColor).toHaveBeenCalledWith("b", "lime");
  });
});
