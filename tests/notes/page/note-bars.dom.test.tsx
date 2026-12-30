/// <reference types="vitest/globals" />

/** The bars around an open note: the path, the edited time, the actions, and the phone's tools. */

import { act, cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";

import { NotesPageBreadcrumb } from "@/components/notes/NotesPageBreadcrumb";
import { NoteDesktopBar, NotePhoneBar, NoteTools, type NoteBarProps } from "@/components/notes/page/NoteBars";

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

function barProps(over: Partial<NoteBarProps> = {}): NoteBarProps {
  return {
    pageId: "p1",
    timestamp: { relative: "2h ago", absolute: "3 Nov 2026, 10:00" },
    showAbsoluteTime: false,
    onToggleTimestamp: vi.fn(),
    isFavorite: false,
    isLocked: false,
    onToggleLock: vi.fn(),
    text: { font: null, textSize: null },
    onTextChange: vi.fn(),
    onFind: vi.fn(),
    getFolding: () => ({ any: true, folded: false }),
    onFoldAll: vi.fn(),
    isReady: true,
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
      expect(items.slice(0, 8)).toEqual(["Find in note", "Fold all", "Font and size", "Lock note", "Log an event", "Copy as text", "Copy as Markdown", "Copy as image"]);
      // Only the phone's holds the rest of the app: a desktop's header has it.
      expect(items.includes("Settings")).toBe(label === "More");
      await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Copy as image" })); });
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

describe("a locked note", () => {
  it("can be unlocked from the menu and the tools, which hold nothing else", async () => {
    const props = barProps({ isLocked: true, getFolding: () => ({ any: false, folded: false }) });
    render(<NoteDesktopBar {...props} />);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Text color" }).disabled).toBe(true);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Note actions" })); });
    expect(screen.queryByRole("menuitem", { name: /fold/i })).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Unlock note" })); });
    expect(props.onToggleLock).toHaveBeenCalledOnce();
    cleanup();

    const onUnlock = vi.fn();
    render(<NoteTools isLocked onUnlock={onUnlock} isReady canUndo canRedo tagIds={[]} onTagIdsChange={() => {}} getInk={noInk} onInk={() => {}} onInsert={() => {}} onLink={() => {}} onChecklist={() => {}} onUndo={() => {}} onRedo={() => {}} />);
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Unlock"]);
    fireEvent.click(screen.getByRole("button"));
    expect(onUnlock).toHaveBeenCalledOnce();
  });
});

describe("the phone's tools", () => {
  const LABELS = ["Add a block", "Link something", "Checklist", "Undo", "Redo"];

  it("runs the matching command, without taking the caret out of the text", () => {
    const run = { onInsert: vi.fn(), onLink: vi.fn(), onChecklist: vi.fn(), onUndo: vi.fn(), onRedo: vi.fn() };
    const onTagIdsChange = vi.fn();
    render(<NoteTools isLocked={false} onUnlock={() => {}} isReady canUndo canRedo tagIds={["t1"]} onTagIdsChange={onTagIdsChange} getInk={noInk} onInk={() => {}} {...run} />);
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
    render(<NoteTools isLocked={false} onUnlock={() => {}} isReady canUndo canRedo tagIds={[]} onTagIdsChange={() => {}} getInk={() => ({ text: "red", highlight: null })} onInk={onInk} onInsert={() => {}} onLink={() => {}} onChecklist={() => {}} onUndo={() => {}} onRedo={() => {}} />);
    const open = () => act(async () => { fireEvent.click(screen.getByRole("button", { name: "Text color" })); });
    await open();
    expect(screen.getByRole("button", { name: "Text red" }).getAttribute("aria-pressed")).toBe("true");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Highlight blue" })); });
    expect(onInk).toHaveBeenLastCalledWith("highlight", "blue");
    await open();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "No text color" })); });
    expect(onInk).toHaveBeenLastCalledWith("text", null);
  });

  it("waits for the note, and for something to undo", () => {
    render(<NoteTools isLocked={false} onUnlock={() => {}} isReady={false} canUndo={false} canRedo={false} tagIds={[]} onTagIdsChange={() => {}} getInk={noInk} onInk={() => {}} onInsert={() => {}} onLink={() => {}} onChecklist={() => {}} onUndo={() => {}} onRedo={() => {}} />);
    for (const label of LABELS) expect(screen.getByRole<HTMLButtonElement>("button", { name: label }).disabled).toBe(true);
  });
});
