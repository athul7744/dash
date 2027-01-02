/// <reference types="vitest/globals" />

/** The bars around an open note: the path, the edited time, the actions, and the phone's tools. */

import { act, cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";

import { NotesPageBreadcrumb } from "@/components/notes/NotesPageBreadcrumb";
import type { TextFormat } from "@/components/notes/page/TextFormatRows";
import { NoteDesktopBar, NotePhoneBar, NoteTools, type NoteBarProps } from "@/components/notes/page/NoteBars";

vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/hooks/use-folders", () => ({ useFolders: () => ({ rows: [], tree: [] }) }));
vi.mock("@/components/events/EventLogNow", () => ({ EventComposeDialog: ({ open, subjectId }: { open: boolean; subjectId: string }) => (open ? <div>log for {subjectId}</div> : null) }));
vi.mock("@/components/toast/ToastProvider", () => ({ useToast: () => ({ toast: () => {} }) }));
vi.mock("@/components/command/CommandPaletteProvider", () => ({ useCommandPalette: () => () => {} }));
vi.mock("@/components/SyncIndicator", () => ({ SyncIndicator: () => <button>sync</button> }));
vi.mock("@/components/LogViewerDialog", () => ({ LogViewerDialog: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ prefetch: () => {} }) }));
vi.mock("@/components/tags/TagSelector", () => ({
  TagSelector: ({ selectedTagIds, onSelectedTagIdsChange, triggerProps }: { selectedTagIds: string[]; onSelectedTagIdsChange: (ids: string[]) => void; triggerProps: object }) => (
    <button {...triggerProps} onClick={() => onSelectedTagIdsChange([...selectedTagIds, "new"])} />
  ),
}));

afterEach(cleanup);

const noInk = () => ({ text: null, highlight: null });

const format = (over: Partial<TextFormat> = {}): TextFormat => ({ getLook: () => ({ marks: [], level: null }), onMark: () => {}, onStyle: () => {}, onClear: () => {}, ...over });

function barProps(over: Partial<NoteBarProps> = {}): NoteBarProps {
  return {
    pageId: "p1",
    timestamp: { relative: "2h ago", absolute: "3 Nov 2026, 10:00" },
    showAbsoluteTime: false,
    onToggleTimestamp: vi.fn(),
    isFavorite: false,
    text: { font: null, textSize: null },
    onTextChange: vi.fn(),
    folderId: null,
    onMoveToFolder: vi.fn(),
    isReadOnly: false,
    onToggleReadOnly: vi.fn(),
    onFind: vi.fn(),
    getFolding: () => ({ any: true, folded: false }),
    onFoldAll: vi.fn(),
    isReady: true,
    lock: "none",
    onChangeLock: vi.fn(),
    isPagesOpen: false,
    onTogglePages: vi.fn(),
    onOpenOutline: vi.fn(),
    onToggleFavorite: vi.fn(),
    onCopyDocument: vi.fn(),
    getText: () => "Coast walk",
    getInk: () => ({ text: null, highlight: null }),
    onInk: vi.fn(),
    onDelete: vi.fn(),
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    canUndo: true,
    canRedo: false,
    path: null,
    ...over,
  };
}

describe("the path", () => {
  it("names the way here and goes back along it", () => {
    const onOpenList = vi.fn();
    const onOpenPage = vi.fn();
    render(<NotesPageBreadcrumb stack={[{ pageId: "a", title: "Reading list" }]} currentTitle="Coast walk" onOpenList={onOpenList} onOpenPage={onOpenPage} />);
    const path = screen.getByRole("navigation", { name: "Path to this note" });
    expect(path.textContent).toBe("NotesReading listCoast walk");
    expect(path.querySelector('[aria-current="page"]')?.textContent).toBe("Coast walk");
    fireEvent.click(screen.getByRole("button", { name: "Reading list" }));
    expect(onOpenPage).toHaveBeenCalledWith("a");
    fireEvent.click(screen.getByRole("button", { name: "Notes" }));
    expect(onOpenList).toHaveBeenCalledOnce();
  });

  it("is still there with no trail", () => {
    render(<NotesPageBreadcrumb stack={[]} currentTitle="Coast walk" onOpenList={() => {}} onOpenPage={() => {}} />);
    expect(screen.getByRole("navigation", { name: "Path to this note" }).textContent).toBe("NotesCoast walk");
  });
});

const openInner = (name: string) => act(async () => { fireEvent.click(screen.getByRole("menuitem", { name })); });

describe("the bars", () => {
  it("runs the phone's buttons", () => {
    const props = barProps();
    render(<NotePhoneBar {...props} />);
    expect(screen.getByRole("button", { name: "sync" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Notes" }));
    fireEvent.click(screen.getByRole("button", { name: "In this note" }));
    fireEvent.click(screen.getByRole("button", { name: "Add to favorites" }));
    fireEvent.click(screen.getByRole("button", { name: "Edited 2h ago" }));
    for (const run of [props.onTogglePages, props.onOpenOutline, props.onToggleFavorite, props.onToggleTimestamp]) expect(run).toHaveBeenCalledOnce();
  });

  it("shows the full date when asked, and a lit star on a favorite", () => {
    render(<NotePhoneBar {...barProps({ showAbsoluteTime: true, isFavorite: true })} />);
    expect(screen.getByText("3 Nov 2026, 10:00")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove from favorites" })).toBeTruthy();
  });

  it("keeps every page action in both menus", async () => {
    for (const [Bar, label] of [[NotePhoneBar, "More"], [NoteDesktopBar, "Note actions"]] as const) {
      const props = barProps();
      render(<Bar {...props} />);
      const open = async () => {
        await act(async () => { fireEvent.click(screen.getByRole("button", { name: label })); });
      };
      await open();
      const items = screen.getAllByRole("menuitem").map((item) => item.textContent);
      expect(items.filter((item) => item !== "Share")).toEqual(["Find in note", "Fold all", "Font and size", "Make read-only", "Log an event", "Move to folder", "Lock with password", "Copy as", "Shortcuts", "Delete note", ...(label === "More" ? ["Go to"] : [])]);
      // Only the phone's holds the rest of the app: a desktop's header has it.
      if (label === "More") {
        await openInner("Go to");
        expect(screen.getByRole("menuitem", { name: "Settings" })).toBeTruthy();
      }
      await openInner("Copy as");
      await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Image" })); });
      expect(props.onCopyDocument).toHaveBeenCalledExactlyOnceWith("image");
      await open();
      await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Delete note" })); });
      expect(props.onDelete).toHaveBeenCalledOnce();
      await open();
      await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Font and size" })); });
      fireEvent.click(screen.getByRole("button", { name: "Mono" }));
      fireEvent.click(screen.getByRole("button", { name: "Large" }));
      expect(vi.mocked(props.onTextChange).mock.calls).toEqual([[{ font: "mono" }], [{ textSize: "large" }]]);
      await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "Close" }).at(-1)!); });
      await open();
      await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Log an event" })); });
      expect(screen.getByText("log for p1")).toBeTruthy();
      cleanup();
    }
  });
});

describe("a read-only note", () => {
  it("can be edited again from the menu and the tools, which hold nothing else", async () => {
    const props = barProps({ isReadOnly: true, getFolding: () => ({ any: false, folded: false }) });
    render(<NoteDesktopBar {...props} />);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Text color" }).disabled).toBe(true);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Note actions" })); });
    expect(screen.queryByRole("menuitem", { name: /fold all/i })).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Allow editing" })); });
    expect(props.onToggleReadOnly).toHaveBeenCalledOnce();
    cleanup();

    const onAllowEditing = vi.fn();
    render(<NoteTools format={format()} isReadOnly onAllowEditing={onAllowEditing} isReady canUndo canRedo tagIds={[]} onTagIdsChange={() => {}} getInk={noInk} onInk={() => {}} onInsert={() => {}} onLink={() => {}} onChecklist={() => {}} onUndo={() => {}} onRedo={() => {}} />);
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Allow editing"]);
    fireEvent.click(screen.getByRole("button"));
    expect(onAllowEditing).toHaveBeenCalledOnce();
  });
});

describe("a note with a lock", () => {
  it("offers nothing that needs its text while it is shut", async () => {
    render(<NoteDesktopBar {...barProps({ lock: "shut" })} />);
    for (const name of ["Text color", "In this note"]) expect(screen.getByRole<HTMLButtonElement>("button", { name }).disabled).toBe(true);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Note actions" })); });
    for (const name of ["Find in note", "Font and size", "Make read-only", "Copy as"]) {
      expect(screen.getByRole("menuitem", { name }).getAttribute("aria-disabled")).toBe("true");
    }
    expect(screen.queryByRole("menuitem", { name: /lock|password/i })).toBeNull();
  });

  it("can be shut, given another password or freed while it is open", async () => {
    const props = barProps({ lock: "open" });
    render(<NoteDesktopBar {...props} />);
    for (const name of ["Lock now", "Change password", "Remove lock"]) {
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Note actions" })); });
      if (name !== "Lock now") await openInner("Lock options");
      await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name })); });
    }
    expect(vi.mocked(props.onChangeLock).mock.calls).toEqual([["close"], ["password"], ["remove"]]);
    expect(screen.queryByRole("menuitem", { name: "Lock with password" })).toBeNull();
  });
});

describe("the phone's tools", () => {
  const LABELS = ["Add a block", "Link something", "Checklist", "Undo", "Redo"];

  it("runs the matching command, without taking the caret out of the text", () => {
    const run = { onInsert: vi.fn(), onLink: vi.fn(), onChecklist: vi.fn(), onUndo: vi.fn(), onRedo: vi.fn() };
    const onTagIdsChange = vi.fn();
    render(<NoteTools format={format()} isReadOnly={false} onAllowEditing={() => {}} isReady canUndo canRedo tagIds={["t1"]} onTagIdsChange={onTagIdsChange} getInk={noInk} onInk={() => {}} {...run} />);
    Object.values(run).forEach((action, index) => {
      const button = screen.getByRole("button", { name: LABELS[index] });
      const press = createEvent.pointerDown(button);
      fireEvent(button, press);
      expect(press.defaultPrevented).toBe(true);
      fireEvent.click(button);
      expect(action).toHaveBeenCalledOnce();
    });
    fireEvent.click(screen.getByRole("button", { name: "Tags" }));
    expect(onTagIdsChange).toHaveBeenCalledWith(["t1", "new"]);
  });

  it("colours words and what is behind them, and shows what is there now", async () => {
    const onInk = vi.fn();
    render(<NoteTools format={format()} isReadOnly={false} onAllowEditing={() => {}} isReady canUndo canRedo tagIds={[]} onTagIdsChange={() => {}} getInk={() => ({ text: "red", highlight: null })} onInk={onInk} onInsert={() => {}} onLink={() => {}} onChecklist={() => {}} onUndo={() => {}} onRedo={() => {}} />);
    const open = () => act(async () => { fireEvent.click(screen.getByRole("button", { name: "Format text" })); });
    await open();
    expect(screen.getByRole("button", { name: "Text red" }).getAttribute("aria-pressed")).toBe("true");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Highlight blue" })); });
    expect(onInk).toHaveBeenLastCalledWith("highlight", "blue");
    await open();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "No text color" })); });
    expect(onInk).toHaveBeenLastCalledWith("text", null);
  });

  it("sets looks and headings one after another from the same menu", async () => {
    const look = { marks: [] as string[], level: null as number | null };
    const onClear = vi.fn();
    const own = format({ getLook: () => ({ ...look }), onMark: (name) => look.marks.push(name), onStyle: (level) => { look.level = level; }, onClear });
    render(<NoteTools isReadOnly={false} onAllowEditing={() => {}} isReady canUndo canRedo tagIds={[]} onTagIdsChange={() => {}} getInk={noInk} onInk={() => {}} format={own} onInsert={() => {}} onLink={() => {}} onChecklist={() => {}} onUndo={() => {}} onRedo={() => {}} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Format text" })); });
    const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");
    expect(pressed("Text")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Bold" }));
    fireEvent.click(screen.getByRole("button", { name: "Italic" }));
    fireEvent.click(screen.getByRole("button", { name: "Heading 2" }));
    expect(["Bold", "Italic", "Strikethrough", "Text", "Heading 2"].map(pressed)).toEqual(["true", "true", "false", "false", "true"]);
    fireEvent.click(screen.getByRole("button", { name: "Clear formatting" }));
    expect(onClear).toHaveBeenCalledOnce();
  });

  it("leaves the words selected when its format menu opens", async () => {
    render(<><p>red torch</p><NoteTools isReadOnly={false} onAllowEditing={() => {}} isReady canUndo canRedo tagIds={[]} onTagIdsChange={() => {}} getInk={noInk} onInk={() => {}} format={format()} onInsert={() => {}} onLink={() => {}} onChecklist={() => {}} onUndo={() => {}} onRedo={() => {}} /></>);
    const words = screen.getByText("red torch").firstChild!;
    window.getSelection()!.setBaseAndExtent(words, 0, words, 3);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Format text" })); });
    await vi.waitFor(() => expect(window.getSelection()!.toString()).toBe("red"));
  });

  it("waits for the note, and for something to undo", () => {
    render(<NoteTools format={format()} isReadOnly={false} onAllowEditing={() => {}} isReady={false} canUndo={false} canRedo={false} tagIds={[]} onTagIdsChange={() => {}} getInk={noInk} onInk={() => {}} onInsert={() => {}} onLink={() => {}} onChecklist={() => {}} onUndo={() => {}} onRedo={() => {}} />);
    for (const label of LABELS) expect(screen.getByRole<HTMLButtonElement>("button", { name: label }).disabled).toBe(true);
  });
});
