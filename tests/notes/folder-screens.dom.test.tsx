/// <reference types="vitest/globals" />

/** Folders on screen, over a real database: the bar on the list, the picker, the editor and dragging. */

import { act, cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ db: null as unknown as import("../tags/sqlite.helpers").TestDatabase, toasts: [] as { message: string; onAction?: () => void }[] }));

vi.mock("@/lib/powersync/db", () => ({ get db() { return h.db; } }));
vi.mock("@/lib/powersync/server-tables", async (original) => ({ ...(await original<object>()), requireServerTable: async () => {} }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: () => Promise.resolve("u") }));
vi.mock("@/hooks/use-media-query", () => ({ useMediaQuery: () => false }));
vi.mock("@/hooks/use-cached-query", () => ({ useCachedQuery: (sql: string, params: unknown[] = []) => ({ data: h.db.all(sql, params), isLoading: false }) }));
vi.mock("@/components/toast/ToastProvider", () => ({ useToast: () => ({ toast: (toast: (typeof h.toasts)[number]) => h.toasts.push(toast) }) }));

import { dragProps } from "@/components/notes/folders/folder-drag";
import { FolderBar, type FolderPlace } from "@/components/notes/folders/FolderBar";
import { FolderPicker } from "@/components/notes/folders/FolderPicker";
import { useFolders } from "@/hooks/use-folders";

import { openTestDatabase } from "../tags/sqlite.helpers";

// cmdk scrolls the current row into view; jsdom has no layout to scroll.
Element.prototype.scrollIntoView = () => {};

const onOpen = vi.fn();
function Bar({ place }: { place: FolderPlace }) {
  return <FolderBar folders={useFolders()} place={place} onOpen={onOpen} />;
}
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
const folder = (id: string) => h.db.all<{ name: string; parent_id: string | null }>("SELECT * FROM folders WHERE id = ?", [id])[0];
const folderOf = (id: string) => h.db.all<{ folder_id: string | null }>("SELECT folder_id FROM pages WHERE id = ?", [id])[0].folder_id;

beforeEach(() => {
  h.db = openTestDatabase();
  h.toasts = [];
  onOpen.mockClear();
  for (const [id, name, parent_id] of [["w", "Work", null], ["p", "Plans", "w"], ["h", "Home", null]] as const) h.db.insert("folders", { id, name, parent_id, color: "sky", sort_rank: id });
  h.db.insert("pages", { id: "n1", title: "one", properties: "{}", folder_id: "p" });
  h.db.insert("pages", { id: "n2", title: "two", properties: "{}" });
  h.db.insert("pages", { id: "journal", title: "day", properties: '{"kind":"journal"}' });
});
afterEach(cleanup);

/** Drop `id` on an element, as a browser does. */
async function drop(kind: "note" | "folder", id: string, target: HTMLElement) {
  const data = new Map<string, string>();
  const dataTransfer = { setData: (type: string, value: string) => data.set(type, value), getData: (type: string) => data.get(type) ?? "", get types() { return [...data.keys()]; } };
  dragProps(kind, id).onDragStart({ dataTransfer } as never);
  const event = createEvent.drop(target);
  Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
  fireEvent(target, event);
  await settle();
}

describe("the bar over the list", () => {
  it("shows the top folders with all they hold, and the notes in none", () => {
    render(<Bar place={null} />);
    expect(screen.getByRole("button", { name: "Work 1" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Plans/ })).toBeNull();
    // The journal day is not a note here.
    fireEvent.click(screen.getByRole("button", { name: "No folder 1" }));
    expect(onOpen).toHaveBeenCalledWith("unfiled");
  });

  it("leads back up from an open folder", () => {
    render(<Bar place="p" />);
    expect(screen.getByRole("heading", { name: "Plans" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Work" }));
    fireEvent.click(screen.getByRole("button", { name: "All notes" }));
    expect(onOpen.mock.calls).toEqual([["w"], [null]]);
  });

  it("makes a folder inside the open one", async () => {
    render(<Bar place="w" />);
    fireEvent.click(screen.getByRole("button", { name: "New folder" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: " Trips " } });
    fireEvent.click(screen.getByRole("button", { name: "Add folder" }));
    await settle();
    expect(h.db.all("SELECT name, parent_id FROM folders WHERE name = 'Trips'")).toHaveLength(1);
    expect(h.db.all<{ parent_id: string }>("SELECT parent_id FROM folders WHERE name = 'Trips'")[0].parent_id).toBe("w");
  });

  it("deletes a folder, goes up, and brings it back with Undo", async () => {
    render(<Bar place="p" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Plans" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await settle();
    expect(folder("p")).toBeUndefined();
    expect(folderOf("n1")).toBeNull();
    expect(onOpen).toHaveBeenCalledWith("w");
    await act(async () => h.toasts[0].onAction?.());
    await settle();
    expect(folder("p").parent_id).toBe("w");
    expect(folderOf("n1")).toBe("p");
  });

  it("takes a dropped note or folder, but not a folder into itself", async () => {
    render(<Bar place="w" />);
    await drop("note", "n2", screen.getByRole("button", { name: "Plans 1" }));
    expect(folderOf("n2")).toBe("p");
    await drop("folder", "w", screen.getByRole("button", { name: /^Plans/ }));
    expect(folder("w").parent_id).toBeNull();
    expect(h.toasts.map((toast) => toast.message)).toEqual(["A folder can't go inside itself"]);
    await drop("folder", "p", screen.getByRole("button", { name: "All notes" }));
    expect(folder("p").parent_id).toBeNull();
  });
});

describe("the fifth level", () => {
  beforeEach(() => {
    for (const [id, parent] of [["l3", "p"], ["l4", "l3"], ["l5", "l4"]]) h.db.insert("folders", { id, name: id, parent_id: parent, color: "sky", sort_rank: id });
    h.db.insert("pages", { id: "n5", title: "five", properties: "{}", folder_id: "l5" });
  });

  it("offers no folder inside it, and says why", () => {
    render(<Bar place="l5" />);
    expect(screen.queryByRole("button", { name: "New folder" })).toBeNull();
    expect(screen.getByText(/5 levels deep/)).toBeTruthy();
  });

  it("still counts at the top what is at the bottom", () => {
    render(<Bar place={null} />);
    expect(screen.getByRole("button", { name: "Work 2" })).toBeTruthy();
  });

  it("can't be picked for a folder, though it can for a note", () => {
    render(<FolderPicker value={null} onPick={() => {}} forFolder />);
    expect(screen.getByRole("option", { name: /l5/ }).getAttribute("aria-disabled")).toBe("true");
    cleanup();
    render(<FolderPicker value={null} onPick={() => {}} />);
    expect(screen.getByRole("option", { name: /l5/ }).getAttribute("aria-disabled")).not.toBe("true");
  });

  it("refuses a dropped folder with the reason", async () => {
    render(<Bar place="l4" />);
    await drop("folder", "h", screen.getByRole("button", { name: "l5 1" }));
    expect(folder("h").parent_id).toBeNull();
    expect(h.toasts[0].message).toBe("Folders can go 5 levels deep");
  });
});

describe("the picker", () => {
  it("picks a folder, or none", () => {
    const onPick = vi.fn();
    render(<FolderPicker value="p" onPick={onPick} />);
    fireEvent.click(screen.getByRole("option", { name: /Home/ }));
    fireEvent.click(screen.getByRole("option", { name: "No folder" }));
    expect(onPick.mock.calls).toEqual([["h"], [null]]);
  });

  it("makes the folder typed, once", async () => {
    const onPick = vi.fn();
    render(<FolderPicker value={null} onPick={onPick} />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "Garden" } });
    const create = screen.getByRole("option", { name: "Create “Garden”" });
    fireEvent.click(create);
    fireEvent.click(create);
    await settle();
    expect(h.db.all("SELECT id FROM folders WHERE name = 'Garden'")).toHaveLength(1);
    expect(onPick).toHaveBeenCalledTimes(1);
  });

  it("leaves out where a folder being moved can't go", () => {
    render(<FolderPicker value={null} onPick={() => {}} movingIds={["w"]} allowCreate={false} noneLabel="Top level" />);
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Top level", "Home"]);
  });
});
