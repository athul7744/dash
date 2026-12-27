import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TrashedItem } from "@/hooks/use-trash";

const h = vi.hoisted(() => ({
  items: [] as unknown[],
  restoreEntity: vi.fn(async () => {}),
  restoreEntities: vi.fn(async () => {}),
  purgeEntities: vi.fn(async () => {}),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: ({ back }: { back: string }) => <a href={back}>Back</a> }));
vi.mock("@/hooks/use-trash", () => ({ useTrashedItems: () => ({ items: h.items, isLoading: false }) }));
vi.mock("@/lib/shared/trash", () => ({ restoreEntity: h.restoreEntity, restoreEntities: h.restoreEntities, purgeEntities: h.purgeEntities }));

import TrashPage from "@/app/trash/page";
import { ToastProvider } from "@/components/toast/ToastProvider";

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const ITEMS: TrashedItem[] = [
  { id: "t", kind: "task", label: "Return [[the parcel|note:3f2b8c1e-1111-4222-8333-444455556666]]", updatedAt: ago(0) },
  { id: "e", kind: "event", label: "Dentist", updatedAt: ago(3) },
  { id: "b", kind: "bookmark", label: "Knots", updatedAt: ago(90) },
];
const show = () => render(<ToastProvider><TrashPage /></ToastProvider>);

beforeEach(() => {
  vi.clearAllMocks();
  h.items = ITEMS;
});

describe("the trash", () => {
  it("draws each item in its own app's colour, with its links as plain words, by age", () => {
    show();
    const row = screen.getByText("Dentist").parentElement!.parentElement!;
    expect(row.querySelector("[data-app]")?.getAttribute("data-app")).toBe("events");
    expect(screen.getByText("Return the parcel")).toBeTruthy();
    expect(screen.getAllByRole("heading").map((el) => el.textContent)).toEqual(["Today", "This week", "Earlier"]);
    expect(screen.getByRole("link", { name: "Back" }).getAttribute("href")).toBe("/");
  });

  it("restores one item at once and says so", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Restore Dentist" }));
    expect(h.restoreEntity).toHaveBeenCalledWith("event", "e");
    expect(await screen.findByText("Restored “Dentist”")).toBeTruthy();
  });

  it("asks before deleting one, and deletes only that one", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Delete Dentist permanently" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(h.purgeEntities).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(h.purgeEntities).toHaveBeenCalledWith([ITEMS[1]]));
  });

  it("restores everything without asking and asks before deleting everything", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Restore all" }));
    await waitFor(() => expect(h.restoreEntities).toHaveBeenCalledWith(ITEMS));
    expect(await screen.findByText("Restored 3 items")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete all" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/This deletes 3 items/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(h.purgeEntities).not.toHaveBeenCalled();
  });

  it("acts on just the ticked ones while selecting", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Knots" }));
    expect(screen.getByText("1 of 3 selected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(h.restoreEntities).toHaveBeenCalledWith([ITEMS[2]]));
  });

  it("says it is empty when it is", () => {
    h.items = [];
    show();
    expect(screen.getByText("Nothing in the trash.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete all" })).toBeNull();
  });
});

describe("the confirm while it fades out", () => {
  // jsdom runs no animations, so a closing dialog would be gone at once. This one never finishes.
  beforeEach(() => {
    Element.prototype.getAnimations = () => [{ finished: new Promise(() => {}), pending: false, playState: "running" } as unknown as Animation];
  });
  afterEach(() => {
    delete (Element.prototype as Partial<Element>).getAnimations;
  });

  const ask = async (button: string) => {
    fireEvent.click(screen.getByRole("button", { name: button }));
    return screen.findByRole("alertdialog");
  };
  const closing = (dialog: HTMLElement) => waitFor(() => expect(dialog.hasAttribute("data-closed")).toBe(true));

  it("deletes once on a double press, and keeps its words", async () => {
    show();
    const dialog = await ask("Delete Dentist permanently");
    const button = within(dialog).getByRole("button", { name: "Delete" });
    fireEvent.click(button);
    fireEvent.click(button);
    await closing(dialog);
    expect(within(dialog).getByText("Delete this for good?")).toBeTruthy();
    expect(within(dialog).getByText(/Dentist/)).toBeTruthy();
    fireEvent.click(button);
    expect(h.purgeEntities.mock.calls).toEqual([[[ITEMS[1]]]]);
  });

  it("deletes nothing once it is cancelled", async () => {
    show();
    const dialog = await ask("Delete Dentist permanently");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await closing(dialog);
    expect(within(dialog).getByText("Delete this for good?")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(h.purgeEntities).not.toHaveBeenCalled();
  });

  it("deletes only what it counted, less what has left the trash since", async () => {
    const view = show();
    const dialog = await ask("Delete all");
    const late: TrashedItem = { id: "n", kind: "note", label: "Late", updatedAt: ago(0) };
    h.items = [late, ITEMS[0], ITEMS[2]];
    view.rerender(<ToastProvider><TrashPage /></ToastProvider>);
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(h.purgeEntities).toHaveBeenCalledWith([ITEMS[0], ITEMS[2]]));
  });
});
