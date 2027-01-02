/// <reference types="vitest/globals" />

/** Picking tags from a note's heading, with the real picker: it stays open while the tags change. */

import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({ isPhone: true }));
const TAGS = [{ id: "t1", name: "walks", color: "green" }, { id: "t2", name: "sea", color: "sky" }];
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/hooks/use-folders", () => ({ useFolders: () => ({ rows: [], tree: [] }) }));
vi.mock("@/hooks/use-media-query", () => ({ useMediaQuery: () => h.isPhone }));
vi.mock("@/components/toast/ToastProvider", () => ({ useToast: () => ({ toast: () => {} }) }));
vi.mock("@/hooks/use-tags", () => ({ useAllTags: () => ({ tags: TAGS }) }));
vi.mock("@/hooks/use-tagged-items", () => ({ useTagUsage: () => ({ usage: new Map(), isLoading: false }) }));

import { NoteHead } from "@/components/notes/page/NoteHead";

Element.prototype.scrollIntoView = () => {};
afterEach(cleanup);

function Head({ tags }: { tags: string[] }) {
  const [picked, setPicked] = useState(tags);
  const nothing = () => {};
  return (
    <NoteHead hasBanner selectedTagIdsDraft={picked} folderId={null} titleDraft="Coast walk" titleError={null} summaryDraft="By the sea" emoji="leaf" isEmojiPickerOpen={false} onTitleChange={nothing} onCommitTitle={nothing} onSummaryChange={nothing} onEmojiPickerOpenChange={nothing} onSelectEmoji={nothing} onSelectedTagIdsChange={setPicked} onFolderChange={nothing} />
  );
}

const pick = async (name: string) => {
  fireEvent.click(screen.getByRole("option", { name: new RegExp(name) }));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
};

describe.each([["a phone", true], ["a desktop", false]])("the tag picker on %s", (_name, isPhone) => {
  beforeEach(() => { h.isPhone = isPhone; });

  it("stays open from the first tag on, and moves beside the tags once closed", async () => {
    render(<Head tags={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.click(screen.getByRole("button", { name: "Add tags" }));
    const dialog = screen.getByRole("dialog");
    await pick("walks");
    expect(screen.getByRole("dialog")).toBe(dialog);
    await pick("sea");
    expect(screen.getByRole("dialog")).toBe(dialog);
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("group", { name: "Add to this note" }).contains(screen.getByRole("button", { name: "Edit tags" }))).toBe(false);
  });

  it("stays open when the last tag is taken off", async () => {
    render(<Head tags={["t1"]} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit tags" }));
    const dialog = screen.getByRole("dialog");
    await pick("walks");
    expect(screen.getByRole("dialog")).toBe(dialog);
  });
});
