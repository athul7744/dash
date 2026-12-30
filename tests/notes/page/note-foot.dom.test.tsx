/// <reference types="vitest/globals" />

/** What stands under a note: who links to it, its files, and what was logged there. */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

import type { LinkedNoteReferenceRow, NoteAttachmentRow } from "@/hooks/use-notes";
import { serializeNoteDocument } from "@/lib/notes/notes-content";

const mocks = vi.hoisted(() => ({
  backlinks: [] as NoteFootProps["linkedItems"],
  occurrences: [] as object[],
  attachFile: vi.fn(),
  deleteAttachmentById: vi.fn(),
  writePageBanner: vi.fn(),
  dispatchOpenEntity: vi.fn(),
}));

vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/hooks/use-events", () => ({ useOccurrences: () => ({ occurrences: mocks.occurrences }) }));
vi.mock("@/hooks/use-attachment-url", () => ({ useAttachmentUrl: () => "blob:file" }));
vi.mock("@/components/events/OccurrenceLog", () => ({ OccurrenceLog: () => <div>the log</div> }));
vi.mock("@/components/links/EntityRefNode", () => ({ dispatchOpenEntity: mocks.dispatchOpenEntity }));
vi.mock("@/components/notes/graph/LocalGraphPanel", () => ({ LocalGraphPanel: () => <div>the graph</div> }));
vi.mock("@/components/notes/page/NoteMentions", () => ({ NoteMentions: () => <div>the mentions</div> }));
vi.mock("@/lib/storage/attachments", () => ({ attachFile: mocks.attachFile, deleteAttachmentById: mocks.deleteAttachmentById, MAX_ATTACHMENT_BYTES: 10 * 1024 * 1024 }));
vi.mock("@/lib/notes/banner", async (original) => ({ ...(await original<object>()), writePageBanner: mocks.writePageBanner }));

import { NoteFoot, type NoteFootProps } from "@/components/notes/page/NoteFoot";

let near: (() => void)[] = [];
const showNear = () => near.forEach((show) => show());

beforeEach(() => {
  mocks.backlinks = [];
  mocks.occurrences = [];
  near = [];
  vi.clearAllMocks();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) { near.push(() => callback([{ isIntersecting: true }])); }
    observe() {}
    disconnect() {}
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const reference = (n: number, text = "We did the Coast walk again"): LinkedNoteReferenceRow => ({
  source_block_id: `b${n}`,
  source_page_id: `p${n}`,
  source_page_title: `Page ${n}`,
  source_block_content: serializeNoteDocument({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] }),
  source_block_updated_at: null,
  source_page_properties: null,
});
const file = (id: string, over: Partial<NoteAttachmentRow> = {}) =>
  ({ id, user_id: "u1", page_id: "note", block_id: null, file_path: `u1/${id}.pdf`, sync_state: "synced", mime_type: "application/pdf", file_name: `${id}.pdf`, ...over }) as NoteAttachmentRow;

const foot = (over: Partial<NoteFootProps> = {}) => {
  const props: NoteFootProps = {
    pageId: "note",
    title: "Coast walk",
    pageProperties: {},
    linkedReferences: [],
    linkedItems: mocks.backlinks,
    attachments: [],
    isLoadingAttachments: false,
    createdAt: "3 Nov 2026, 10:00",
    blocks: Array.from({ length: 14 }, () => ({ content: null })),
    onOpenPage: vi.fn(),
    ...over,
  };
  return { props, ...render(<NoteFoot {...props} />) };
};

describe("NoteFoot", () => {
  it("stays small when there is nothing to show", () => {
    foot();
    expect(screen.queryByText("Linked from")).toBeNull();
    expect(screen.queryByText("Files")).toBeNull();
    expect(screen.queryByText("Logged here")).toBeNull();
    expect(screen.getByRole("button", { name: "Add a file" })).toBeTruthy();
    expect(screen.getByText("Created 3 Nov 2026, 10:00. 14 blocks.")).toBeTruthy();
  });

  it("counts the words and how long they take to read", () => {
    const { container } = foot({ blocks: [{ content: reference(1, "word ".repeat(700)).source_block_content }] });
    expect(container.textContent).toContain("1 block. 700 words, 3 min read.");
  });

  it("offers nothing that changes the files of a read-only note", () => {
    foot({ isReadOnly: true, attachments: [file("plan")] });
    expect(screen.getByRole("link", { name: "Open plan.pdf" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete plan.pdf" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add a file" })).toBeNull();
  });

  it("lists the notes that link here with the words around the link, and opens them", () => {
    const { props, container } = foot({ linkedReferences: [reference(1)] });
    expect(container.textContent).toContain("We did the Coast walk again");
    // The note's own name is picked out of the snippet.
    expect(container.querySelector(".line-clamp-2 .text-app")?.textContent).toBe("Coast walk");
    fireEvent.click(screen.getByRole("button", { name: /Page 1/ }));
    expect(props.onOpenPage).toHaveBeenCalledWith("p1");
  });

  it("lists items from the other apps, and no note twice", () => {
    mocks.backlinks = [{ kind: "task", id: "t1", label: "Book the train" }];
    foot({ linkedReferences: [reference(1)] });
    expect(screen.getAllByRole("button", { name: /Page 1/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Book the train" }));
    expect(mocks.dispatchOpenEntity).toHaveBeenCalledWith("task", "t1");
  });

  it("shows a long list in part, and all of it when asked", () => {
    foot({ linkedReferences: Array.from({ length: 12 }, (_, n) => reference(n)) });
    expect(screen.getAllByRole("button", { name: /^Page/ })).toHaveLength(8);
    fireEvent.click(screen.getByRole("button", { name: "Show all 12" }));
    expect(screen.getAllByRole("button", { name: /^Page/ })).toHaveLength(12);
  });

  it("reads the graph only once it is close to being seen", () => {
    foot();
    expect(screen.queryByText("the graph")).toBeNull();
    act(() => showNear());
    expect(screen.getByText("the graph")).toBeTruthy();
  });

  it("opens and deletes files, but leaves an image in the text to the text", () => {
    foot({ attachments: [file("plan"), file("photo", { block_id: "b1" })] });
    expect(screen.getByRole("link", { name: "Open plan.pdf" }).getAttribute("href")).toBe("blob:file");
    expect(screen.queryByRole("button", { name: "Delete photo.pdf" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Delete plan.pdf" }));
    expect(mocks.deleteAttachmentById).toHaveBeenCalledWith("plan");
    expect(mocks.writePageBanner).not.toHaveBeenCalled();
  });

  it("clears the banner along with its file", () => {
    foot({ attachments: [file("cover")], pageProperties: { banner: "cover" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete cover.pdf" }));
    expect(mocks.writePageBanner).toHaveBeenCalledWith("note", null, expect.anything());
  });

  it("adds files, and says which one it couldn't", async () => {
    mocks.attachFile.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("too big"));
    foot();
    const files = [new File(["a"], "a.pdf"), new File(["b"], "b.pdf")];
    await act(async () => { fireEvent.change(screen.getByLabelText("Files to add"), { target: { files } }); });
    expect(mocks.attachFile).toHaveBeenCalledWith(files[0], { pageId: "note" }, {});
    expect(screen.getByRole("alert").textContent).toContain("b.pdf");
  });

  it("shows the log once something is in it", () => {
    mocks.occurrences = [{}];
    foot();
    expect(screen.getByText("Logged here")).toBeTruthy();
    expect(screen.getByText("the log")).toBeTruthy();
  });
});
