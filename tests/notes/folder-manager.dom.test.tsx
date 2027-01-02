/// <reference types="vitest/globals" />

/** All folders, over a real database: the two views, picking, moving and deleting. */

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const h = vi.hoisted(() => ({ db: null as unknown as import("../tags/sqlite.helpers").TestDatabase, toasts: [] as { message: string; onAction?: () => void }[] }));

vi.mock("@/lib/powersync/db", () => ({ get db() { return h.db; } }));
vi.mock("@/lib/powersync/server-tables", async (original) => ({ ...(await original<object>()), requireServerTable: async () => {} }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: () => Promise.resolve("u") }));
vi.mock("@/hooks/use-media-query", () => ({ useMediaQuery: () => false }));
vi.mock("@/hooks/use-cached-query", () => ({ useCachedQuery: (sql: string, params: unknown[] = []) => ({ data: h.db.all(sql, params), isLoading: false }) }));
vi.mock("@/components/toast/ToastProvider", () => ({ useToast: () => ({ toast: (toast: (typeof h.toasts)[number]) => h.toasts.push(toast) }) }));

import { useState } from "react";

import { FolderManager } from "@/components/notes/folders/FolderManager";
import { useFolders } from "@/hooks/use-folders";

import { openTestDatabase } from "../tags/sqlite.helpers";

Element.prototype.scrollIntoView = () => {};

const onOpen = vi.fn();
const onSelectPage = vi.fn();
type Page = { id: string; title: string; folder_id: string | null; deleted_at: string | null };
function Manager({ place = "all", having }: { place?: string; /** What the query for a tag gives. */ having?: string[] }) {
  const [openKeys, setOpenKeys] = useState(new Set<string>());
  const pages = h.db.all<Page>("SELECT * FROM pages WHERE deleted_at IS NULL").filter((page) => !having || having.includes(page.id)).map((page) => ({ id: page.id, title: page.title, emoji: null, properties: "{}", folderId: page.folder_id, updatedAt: null }));
  return <FolderManager folders={useFolders()} place={place} pages={pages} isFiltered={having !== undefined} openKeys={openKeys} onToggle={(key) => setOpenKeys(new Set([...openKeys, key]))} onOpen={onOpen} onSelectPage={onSelectPage} tagsOf={(id) => (id === "n3" ? [{ id: "t", key: "t", name: "walks", color: "green" }] : [])} />;
}
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = async (name: string | RegExp) => { fireEvent.click(button(name)); await settle(); };
const pick = (name: string) => fireEvent.click(screen.getByRole("checkbox", { name }));
const places = () => Object.fromEntries([
  ...h.db.all<{ id: string; parent_id: string | null }>("SELECT id, parent_id FROM folders").map((row) => [row.id, row.parent_id]),
  ...h.db.all<Page>("SELECT * FROM pages").map((row) => [row.id, row.deleted_at ? "trash" : row.folder_id]),
]);

// Work > Plans > Spring, and Home. n1 in Plans, n2 in Spring, n3 in none, n4 in Home.
const START = { w: null, p: "w", s: "p", h: null, n1: "p", n2: "s", n3: null, n4: "h" };
beforeEach(() => {
  localStorage.clear();
  h.db = openTestDatabase();
  h.toasts = [];
  vi.clearAllMocks();
  for (const [id, name, parent_id] of [["w", "Work", null], ["p", "Plans", "w"], ["s", "Spring", "p"], ["h", "Home", null]] as const) h.db.insert("folders", { id, name, parent_id, color: "sky", sort_rank: id });
  for (const [id, title, folder_id] of [["n1", "one", "p"], ["n2", "two", "s"], ["n3", "three", null], ["n4", "four", "h"]] as const) h.db.insert("pages", { id, title, properties: "{}", folder_id });
});
afterEach(cleanup);

describe("the two views", () => {
  it("has every level in the tree, with a folder's notes behind its arrow", async () => {
    render(<Manager />);
    expect(screen.queryByRole("link")).toBeNull();
    // Work has no notes of its own.
    expect(screen.queryByRole("button", { name: "Notes in Work" })).toBeNull();
    await press("Notes in Plans");
    fireEvent.click(screen.getByRole("link", { name: "one" }));
    expect(onSelectPage).toHaveBeenCalledWith("n1");
    await press("Spring 1");
    expect(onOpen).toHaveBeenCalledWith("s");
  });

  it("has one level in the cards, and remembers them", async () => {
    render(<Manager />);
    await press("Cards");
    expect(button("Work 1 folder and 2 notes")).toBeTruthy();
    expect(screen.queryByText("Plans")).toBeNull();
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(["threewalks"]);
    cleanup();
    render(<Manager place="p" />);
    expect(button("Spring 1 note")).toBeTruthy();
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(["one"]);
  });
});

it("shows a note's tags, by color in the tree and by name on a card", async () => {
  render(<Manager />);
  await press("Notes in no folder");
  expect(screen.getByTitle("walks").querySelector(".sr-only")!.textContent).toBe("walks");
  await press("Cards");
  expect(within(screen.getByRole("link", { name: /three/ })).getByText("walks").className).not.toContain("sr-only");
});

describe("picking", () => {
  it("takes what is inside a picked folder along, and doesn't count it twice", async () => {
    render(<Manager />);
    await press("Select");
    pick("Spring");
    expect(screen.getByRole("status").textContent).toBe("1 picked");
    pick("Work");
    expect(screen.getByRole("status").textContent).toBe("1 picked");
    const spring = screen.getByRole("checkbox", { name: "Spring" }) as HTMLButtonElement;
    expect([spring.getAttribute("aria-checked"), spring.disabled]).toEqual(["true", true]);
    pick("Work");
    expect(spring.disabled).toBe(false);
  });

  it("starts from a long press, and ends on Escape", async () => {
    render(<Manager />);
    const event = new MouseEvent("pointerdown", { bubbles: true });
    Object.defineProperty(event, "pointerType", { value: "touch" });
    fireEvent(button("Home 1"), event);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 500)); });
    const home = screen.getByRole("checkbox", { name: "Home" });
    // Lifting the finger sends a click, which must not put it back or open it.
    fireEvent.click(home);
    expect(home.getAttribute("aria-checked")).toBe("true");
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(home);
    expect(home.getAttribute("aria-checked")).toBe("false");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("picks all that is at this level", async () => {
    render(<Manager />);
    await press("Select");
    await press("All");
    expect(screen.getByRole("status").textContent).toBe("3 picked");
    await press("None");
    expect((button("Move") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("with a tag chosen", () => {
  it("shows only the notes that have it and the folders they are in", async () => {
    render(<Manager having={["n2", "n3"]} />);
    expect(screen.getAllByRole("button", { name: /^(Work|Plans|Spring|Home)/ }).map((item) => item.textContent)).toEqual(["Work1", "Plans1", "Spring1"]);
    await press("Cards");
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(["threewalks"]);
    cleanup();
    render(<Manager place="h" having={[]} />);
    expect(screen.getByText("No note here has this tag.")).toBeTruthy();
  });

  it("picks those notes alone with All, and never a folder with its other notes", async () => {
    render(<Manager having={["n2", "n3"]} />);
    await press("Select");
    fireEvent.click(within(screen.getByRole("toolbar")).getByRole("button", { name: "All" }));
    await press("Delete");
    expect(places()).toEqual({ ...START, n2: "trash", n3: "trash" });
  });

  it("says what a picked folder really holds before deleting it", async () => {
    render(<Manager having={["n2"]} />);
    await press("Select");
    pick("Work");
    await press("Delete");
    expect(screen.getByRole("alertdialog").textContent).toContain("The folder holds 2 folders and 2 notes.");
  });
});

describe("moving", () => {
  it("moves folders and notes together, and back with Undo", async () => {
    render(<Manager />);
    await press("Notes in no folder");
    await press("Select");
    pick("Plans");
    pick("three");
    await press("Move");
    const dialog = screen.getByRole("dialog");
    // Not into itself.
    expect(within(dialog).queryByRole("option", { name: /Plans|Spring/ })).toBeNull();
    fireEvent.click(within(dialog).getByRole("option", { name: /Home/ }));
    await settle();
    expect(places()).toEqual({ ...START, p: "h", n3: "h" });
    expect(h.toasts[0].message).toBe("Moved 1 folder and 1 note to Home");
    expect(screen.queryByRole("toolbar")).toBeNull();
    await act(async () => h.toasts[0].onAction?.());
    await settle();
    expect(places()).toEqual(START);
  });
});

describe("deleting", () => {
  const ask = async () => {
    render(<Manager />);
    await press("Select");
    pick("Work");
    await press("Delete");
    expect(screen.getByRole("alertdialog").textContent).toContain("The folder holds 2 folders and 2 notes.");
  };
  const undo = async () => {
    await act(async () => h.toasts[0].onAction?.());
    await settle();
    expect(places()).toEqual(START);
  };

  it("keeps what is inside when told to", async () => {
    await ask();
    await press("Keep what is inside");
    expect(places()).toEqual({ p: null, s: "p", h: null, n1: "p", n2: "s", n3: null, n4: "h" });
    await undo();
  });

  it("deletes everything inside when told to", async () => {
    await ask();
    await press("Delete everything");
    expect(places()).toEqual({ h: null, n1: "trash", n2: "trash", n3: null, n4: "h" });
    expect(h.toasts[0].message).toBe("Deleted 3 folders and 2 notes");
    await undo();
  });

  it("asks nothing about notes alone", async () => {
    render(<Manager place="h" />);
    await press("Select");
    pick("four");
    await press("Delete");
    expect(places().n4).toBe("trash");
    await undo();
  });
});
