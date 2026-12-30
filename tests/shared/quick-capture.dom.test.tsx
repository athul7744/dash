import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const save = vi.hoisted(() => vi.fn(async (input: { target: string }) => ({ appId: `${input.target}s`, itemId: "x1" })));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "user-1" }));
vi.mock("@/lib/shared/capture-actions", () => ({
  saveCapture: save,
  buildCaptureInput: (target: string, fields: object) => ({ target, ...fields }),
  captureResultHref: () => "/tasks",
}));
vi.mock("@/lib/bookmarks/fetch-metadata", () => ({ fetchBookmarkMetadata: async () => null }));
vi.mock("@/components/tags/TagSelector", () => ({ TagSelector: () => null }));
vi.mock("@/components/tasks/TaskMetadataEditor", () => ({ TaskMetadataEditor: () => <div>due date</div> }));

import { QuickCapture } from "@/components/capture/QuickCapture";
import { readDraft, writeDraft } from "@/lib/shared/draft";
import { ToastProvider } from "@/components/toast/ToastProvider";

const onOpenChange = vi.fn();
const field = () => screen.getByRole("textbox", { name: "Text or link" });
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const pressed = () => screen.getAllByRole("button").filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent);
const click = async (name: string) => { await act(async () => { fireEvent.click(button(name)); }); };

beforeEach(() => {
  writeDraft("capture", "");
  vi.clearAllMocks();
  render(<ToastProvider><QuickCapture open onOpenChange={onOpenChange} /></ToastProvider>);
});

describe("QuickCapture", () => {
  it("guesses the type until one is picked, then leaves it alone", () => {
    type("https://example.com/a");
    expect(pressed()).toEqual(["Link"]);
    fireEvent.click(button("Task"));
    type("just a thought");
    expect(pressed()).toEqual(["Task"]);
  });

  it("saves a task with what was typed as its title", async () => {
    type("Buy bread");
    fireEvent.click(button("Task"));
    await click("Save");
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ target: "task", title: "Buy bread" }));
    expect(screen.getByText("Saved to Tasks")).toBeTruthy();
  });

  it("won't save words as a link", () => {
    expect(button("Save").disabled).toBe(true);
    type("no address here");
    fireEvent.click(button("Link"));
    expect(button("Save").disabled).toBe(true);
  });

  it("saves on Ctrl+Enter, and starts over for another", async () => {
    type("A short line");
    await act(async () => { fireEvent.keyDown(field(), { key: "Enter", ctrlKey: true }); });
    expect(save).toHaveBeenCalledTimes(1);
    await click("Capture another");
    expect((field() as HTMLTextAreaElement).value).toBe("");
  });

  it("carries the text and the chosen type into the details", async () => {
    type("Buy bread");
    fireEvent.click(button("Task"));
    await click("Add details");
    expect(screen.getByText("due date")).toBeTruthy();
    expect((screen.getByRole("textbox", { name: "Task" }) as HTMLTextAreaElement).value).toBe("Buy bread");
    await click("Save to Tasks");
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ target: "task", title: "Buy bread" }));
  });

  it("moves the words to the field the type picked in the details needs", async () => {
    type("Buy bread");
    fireEvent.click(button("Note"));
    await click("Add details");
    await click("Task");
    expect((screen.getByRole("textbox", { name: "Task" }) as HTMLTextAreaElement).value).toBe("Buy bread");
    await click("Note");
    await click("Save to Notes");
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ target: "note", title: "", text: "Buy bread" }));
  });

  it("says when a save failed, and keeps the text", async () => {
    save.mockRejectedValueOnce(new Error("no room"));
    type("Buy bread");
    await click("Save");
    expect(screen.getByText("Couldn't save that")).toBeTruthy();
    expect((field() as HTMLTextAreaElement).value).toBe("Buy bread");
  });

  it("closes as it opens the saved item", async () => {
    type("Buy bread");
    fireEvent.click(button("Task"));
    await click("Save");
    fireEvent.click(screen.getByText(/Open Tasks/));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows a note's link in the details, so it can be seen and taken out", async () => {
    type("https://example.com/a");
    fireEvent.click(button("Note"));
    expect(button("Save").disabled).toBe(false);
    await click("Add details");
    expect((screen.getByRole("textbox", { name: "Link" }) as HTMLInputElement).value).toBe("https://example.com/a");
  });
});

describe("what was typed and not saved", () => {
  const opened = async (open: boolean, rerender?: ReturnType<typeof render>["rerender"]) => {
    const tree = <ToastProvider><QuickCapture open={open} onOpenChange={onOpenChange} /></ToastProvider>;
    if (rerender) return void (await act(async () => rerender(tree)));
    cleanup();
    return render(tree).rerender;
  };

  it("is there again after the app was ended, and gone once saved or closed", async () => {
    type("Half a thought");
    // Ended: nothing gets to close the form.
    const rerender = (await opened(false))!;
    await opened(true, rerender);
    expect((field() as HTMLTextAreaElement).value).toBe("Half a thought");

    await opened(false, rerender);
    await opened(true, rerender);
    expect((field() as HTMLTextAreaElement).value).toBe("");

    type("Buy bread");
    await click("Save");
    expect(await readDraft("capture")).toBe("");
  });

  it("is gone once saved from the details, and another starts empty", async () => {
    type("Buy bread");
    fireEvent.click(button("Task"));
    await click("Add details");
    await click("Save to Tasks");
    expect(screen.getByText("Saved to Tasks")).toBeTruthy();
    expect(await readDraft("capture")).toBe("");
    await click("Capture another");
    expect((field() as HTMLTextAreaElement).value).toBe("");
  });
});
