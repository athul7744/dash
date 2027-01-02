/// <reference types="vitest/globals" />

/**
 * What is open over a note stays with that note. The browser's Back changes the
 * page under it without a word to the app, so these change the address directly.
 */

import { useEffect, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import type { MainAction } from "@/components/shell/MainButton";

const mocks = vi.hoisted(() => ({ pathname: "/notes/b", search: "", made: [] as unknown[][], deleted: [] as string[], loadingFavorites: false, folderPages: [] as { id: string; properties?: string | null }[] }));

vi.mock("@/components/toast/ToastProvider", () => ({ useToast: () => ({ toast: () => {} }) }));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname, useRouter: () => ({ push: () => {}, prefetch: () => {} }), useSearchParams: () => new URLSearchParams(mocks.search) }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/hooks/use-media-query", () => ({ useMediaQuery: () => true }));
vi.mock("@/hooks/use-tags", () => ({ useAllTags: () => ({ tags: [] }) }));
vi.mock("@/hooks/use-new-item-param", () => ({ useNewItemParam: () => {} }));
vi.mock("@/hooks/use-notes", () => {
  const pages = ["a", "b"].map((id) => ({ id, title: `Note ${id}`, properties: "{}", folder_id: id === "a" ? "f1" : "gone" }));
  const read = () => ({ pages, isLoading: false });
  return { RECENT_PAGE_SIZE: 16, preloadNote: async () => {}, useAllNotePages: read, useAllNotePagesWithPreview: read, useRecentNotePages: read, useNoteTags: () => [], useTaggedNotePages: () => null, useFavoriteNotePages: () => ({ pages, isLoading: mocks.loadingFavorites }) };
});
vi.mock("@/hooks/use-folders", () => {
  const folders = { rows: [{ id: "f1", name: "Work", parent_id: null }], tree: [{ id: "f1", name: "Work", color: "sky", parentId: null, depth: 0, count: 1, total: 1, children: [] }], unfiled: 1, isLoading: false };
  return { useFolders: () => folders };
});
vi.mock("@/components/AppHeader", () => ({ AppHeader: ({ phoneTools, mainAction }: { phoneTools?: ReactNode; mainAction?: MainAction }) => <div>{phoneTools}{mainAction?.side ? <button onClick={mainAction.side.onClick}>{mainAction.side.label}</button> : null}</div> }));
vi.mock("@/components/shell/MainButton", () => ({ MainButton: () => null }));
vi.mock("@/components/SyncIndicator", () => ({ SyncIndicator: () => null }));
vi.mock("@/components/events/EventLogNow", () => ({ EventComposeDialog: () => null }));
vi.mock("@/components/shell/AppBar", () => ({ MoreMenu: ({ items }: { items: ReactNode }) => <>{items}</> }));
vi.mock("@/components/ui/dropdown-menu", () => {
  const Pass = ({ children }: { children?: ReactNode }) => <>{children}</>;
  const Item = ({ children, onClick }: { children?: ReactNode; onClick?: () => void }) => <button onClick={onClick}>{children}</button>;
  return { DropdownMenu: Pass, DropdownMenuTrigger: Pass, DropdownMenuContent: () => null, DropdownMenuItem: Item, DropdownMenuSeparator: () => null, DropdownMenuSub: Pass, DropdownMenuSubTrigger: Pass, DropdownMenuSubContent: () => null, DropdownMenuRadioGroup: Pass, DropdownMenuRadioItem: Pass };
});
vi.mock("@/components/tags/TagSelector", async () => {
  const { useState } = await import("react");
  return {
    TagSelector: function TagSelector() {
      const [open, setOpen] = useState(false);
      return open ? <p>tag picker</p> : <button onClick={() => setOpen(true)}>Tags</button>;
    },
  };
});
vi.mock("@/components/notes/page/NotesPageSearchPopup", () => ({ NotesPageSearchPopup: ({ onCreateUntitled }: { onCreateUntitled: () => void }) => <button onClick={onCreateUntitled}>untitled</button> }));
vi.mock("@/components/notes/page/NotesPagesPanel", () => ({ NotesPagesPanel: ({ folderPages }: { folderPages: { id: string; properties?: string | null }[] }) => { mocks.folderPages = folderPages; return null; }, NotesPagesDrawer: ({ open }: { open: boolean }) => (open ? <p>pages drawer</p> : null) }));
vi.mock("@/components/notes/ManagePropertiesDialog", () => ({ ManagePropertiesDialog: () => null }));
vi.mock("@/components/notes/PagePeekPopover", () => ({ PagePeekPopover: () => null }));
vi.mock("@/components/notes/page/NotesOverview", () => ({ NotesOverview: ({ isLoading, recentPages }: { isLoading: boolean; recentPages: { id: string }[] }) => <><p>{isLoading ? "list waiting" : "list ready"}</p><p data-testid="shown">{recentPages.map((page) => page.id).join(" ")}</p></> }));
vi.mock("@/lib/notes/editor/block-persister", () => ({ flushAllBlockDocumentPersisters: () => {} }));
vi.mock("@/components/notes/page/NotePageShell", () => ({
  NotePageShell: function NotePageShell({ pageId, onStateChange, isOutlineOpen }: { pageId: string; onStateChange: (handle: object) => void; isOutlineOpen: boolean }) {
    useEffect(() => {
      onStateChange({ pageId, isReady: true, title: `Note ${pageId}`, tagIds: [], updatedTimestamp: null, deletePage: () => mocks.deleted.push(pageId) });
    }, [pageId, onStateChange]);
    return isOutlineOpen ? <p>outline</p> : null;
  },
}));

vi.mock("@/lib/notes/notes", async (original) => ({ ...(await original<object>()), createNoteFromText: async (...args: unknown[]) => { mocks.made.push(args); return "new"; } }));

import { NotesWorkspace } from "@/components/notes/page/NotesWorkspace";

async function openNoteB() {
  mocks.pathname = "/notes/b";
  const view = render(<NotesWorkspace />);
  await act(async () => {});
  return async (pathname: string) => {
    mocks.pathname = pathname;
    view.rerender(<NotesWorkspace />);
    await act(async () => {});
  };
}
const press = (name: string) => act(async () => { fireEvent.click(screen.getAllByRole("button", { name })[0]); });

beforeEach(() => { mocks.deleted = []; });
afterEach(cleanup);

describe("the list of notes", () => {
  it.each([
    ["", "All notes", ["a b"], null],
    ["folder=all", "All folders", [], null],
    ["folder=f1", "All folders", ["Note a"], "f1"],
    // Note b names a folder that is gone.
    ["folder=unfiled", "All folders", ["Note b"], null],
    ["folder=deleted", "All folders", [], null],
  ])("at ?%s shows %s, and files a new note there", async (search, view, shown, filedIn) => {
    mocks.pathname = "/notes";
    mocks.search = search;
    mocks.made = [];
    render(<NotesWorkspace />);
    await act(async () => {});
    expect(screen.getAllByRole("button", { pressed: true })[0].textContent).toBe(view);
    expect([...screen.queryAllByTestId("shown"), ...screen.queryAllByRole("link")].map((item) => item.textContent)).toEqual(shown);
    await press("untitled");
    expect(mocks.made).toEqual([["Untitled", "", filedIn]]);
    mocks.search = "";
  });

  it.each([["", "Top level"], ["folder=f1", "Work"]])("adds a folder beside New note, at ?%s in %s", async (search, parent) => {
    mocks.pathname = "/notes";
    mocks.search = search;
    render(<NotesWorkspace />);
    await press("New folder");
    expect(within(screen.getByRole("dialog")).getByText("Inside").parentElement!.textContent).toBe(`Inside${parent}`);
    mocks.search = "";
  });

  it("gives the folder rows what marks a locked note", async () => {
    await openNoteB();
    expect(mocks.folderPages.map((page) => page.properties)).toEqual(["{}", "{}"]);
  });

  it("waits for the favorites as well, which sit above the rest", async () => {
    mocks.pathname = "/notes";
    mocks.loadingFavorites = true;
    const view = render(<NotesWorkspace />);
    await act(async () => {});
    expect(screen.getByText("list waiting")).toBeTruthy();
    mocks.loadingFavorites = false;
    view.rerender(<NotesWorkspace />);
    await act(async () => {});
    expect(screen.getByText("list ready")).toBeTruthy();
  });
});

describe("leaving a note with something open over it", () => {
  it("deletes the note it asked about", async () => {
    await openNoteB();
    await press("Delete note");
    await press("Move to Trash");
    expect(mocks.deleted).toEqual(["b"]);
  });

  it("drops the delete question, for good", async () => {
    const go = await openNoteB();
    await press("Delete note");
    await go("/notes/a");
    expect(screen.queryByRole("button", { name: "Move to Trash" })).toBeNull();
    // Forward again doesn't bring the question back.
    await go("/notes/b");
    expect(screen.queryByRole("button", { name: "Move to Trash" })).toBeNull();
  });

  it.each([
    ["Notes", "pages drawer"],
    ["In this note", "outline"],
    ["Tags", "tag picker"],
  ])("closes what %s opened", async (button, open) => {
    const go = await openNoteB();
    await press(button);
    expect(screen.getByText(open)).toBeTruthy();
    await go("/notes/a");
    expect(screen.queryByText(open)).toBeNull();
  });
});
