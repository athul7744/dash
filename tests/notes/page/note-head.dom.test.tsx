/// <reference types="vitest/globals" />

/** A note's heading: its title, summary and tags, and what it offers when they are missing. */

import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/hooks/use-tags", () => ({ useAllTags: () => ({ tags: [{ id: "t1", name: "walks", color: "green" }] }) }));
vi.mock("@/components/tags/TagSelector", () => ({
  TagSelector: ({ selectedTagIds, onSelectedTagIdsChange, triggerProps, triggerContent }: { selectedTagIds: string[]; onSelectedTagIdsChange: (ids: string[]) => void; triggerProps: object; triggerContent: ReactNode }) => (
    <button {...triggerProps} onClick={() => onSelectedTagIdsChange([...selectedTagIds, "t2"])}>{triggerContent}</button>
  ),
}));

import { NoteHead, type NoteHeadProps } from "@/components/notes/page/NoteHead";

afterEach(cleanup);

function head(over: Partial<NoteHeadProps> = {}) {
  const props: NoteHeadProps = {
    hasBanner: false,
    selectedTagIdsDraft: [],
    titleDraft: "Coast walk",
    titleError: null,
    summaryDraft: "",
    emoji: null,
    isEmojiPickerOpen: false,
    onTitleChange: vi.fn(),
    onCommitTitle: vi.fn(),
    onSummaryChange: vi.fn(),
    onEmojiPickerOpenChange: vi.fn(),
    onSelectEmoji: vi.fn(),
    onSelectedTagIdsChange: vi.fn(),
    ...over,
  };
  render(<NoteHead {...props} />);
  return props;
}

describe("NoteHead", () => {
  it("edits the title on one line, and saves it on Enter", () => {
    const props = head();
    const title = screen.getByRole("textbox", { name: "Page title" });
    fireEvent.change(title, { target: { value: "Coast\nwalks" } });
    expect(props.onTitleChange).toHaveBeenCalledWith("Coast walks");
    title.focus();
    fireEvent.keyDown(title, { key: "Enter" });
    expect(props.onCommitTitle).toHaveBeenCalledOnce();
  });

  it("says what is wrong with a title", () => {
    head({ titleError: "That title is taken." });
    expect(screen.getByRole("alert").textContent).toBe("That title is taken.");
  });

  it("opens the summary for editing, and offers one when there is none", () => {
    const props = head({ summaryDraft: "Four days by the sea" });
    expect(screen.queryByRole("button", { name: "Add summary" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Four days by the sea" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Summary" }), { target: { value: "Three days" } });
    expect(props.onSummaryChange).toHaveBeenCalledWith("Three days");
    cleanup();
    head();
    fireEvent.click(screen.getByRole("button", { name: "Add summary" }));
    expect(screen.getByRole("textbox", { name: "Summary" })).toBeTruthy();
  });

  it("adds a line to the summary on Shift+Enter, and closes it on Enter", () => {
    head({ summaryDraft: "One line" });
    fireEvent.click(screen.getByRole("button", { name: "One line" }));
    const summary = screen.getByRole("textbox", { name: "Summary" });
    expect(fireEvent.keyDown(summary, { key: "Enter", shiftKey: true })).toBe(true);
    expect(screen.queryByRole("textbox", { name: "Summary" })).not.toBeNull();
    fireEvent.keyDown(summary, { key: "Enter" });
    expect(screen.queryByRole("textbox", { name: "Summary" })).toBeNull();
  });

  it("leaves an Enter that accepts a word to the input method", () => {
    const props = head({ summaryDraft: "One line" });
    const title = screen.getByRole("textbox", { name: "Page title" });
    title.focus();
    fireEvent.keyDown(title, { key: "Enter", isComposing: true });
    expect(props.onCommitTitle).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "One line" }));
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Summary" }), { key: "Enter", isComposing: true });
    expect(screen.queryByRole("textbox", { name: "Summary" })).not.toBeNull();
  });

  it("links each tag to its page, and hands changes back", () => {
    const props = head({ selectedTagIdsDraft: ["t1"] });
    expect(screen.getByRole("link", { name: /walks/ }).getAttribute("href")).toContain("/tags");
    fireEvent.click(screen.getByRole("button", { name: "Edit tags" }));
    expect(props.onSelectedTagIdsChange).toHaveBeenCalledWith(["t1", "t2"]);
  });
});
