/// <reference types="vitest/globals" />

/** The popup that finds a note or starts one. */

import type { ComponentProps, ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/components/ui/search-popup", () => ({
  SearchPopup: ({ title, children }: { title: string; children: ReactNode }) => <Command shouldFilter={false}><h1>{title}</h1><CommandList>{children}</CommandList></Command>,
}));

import { NotesPageSearchPopup } from "@/components/notes/page/NotesPageSearchPopup";
import { Command, CommandList } from "@/components/ui/command";

type Props = ComponentProps<typeof NotesPageSearchPopup>;
const PAGES = [{ id: "a", title: "Coast walk", summary: null, emoji: null }] as unknown as Props["filteredPages"];

function show(props: Partial<Props>) {
  const base = { open: true, onOpenChange: vi.fn(), query: "", onQueryChange: vi.fn(), filteredPages: PAGES, canCreatePage: false, titleToCreate: "", isCreatingPage: false, onSelectPage: vi.fn(), onCreatePage: vi.fn(), onCreateUntitled: vi.fn() };
  const all = { ...base, ...props } as unknown as Props;
  render(<NotesPageSearchPopup {...all} />);
  return all;
}
const options = () => screen.getAllByRole("option").map((option) => option.textContent);

beforeAll(() => { Element.prototype.scrollIntoView = () => {}; });
afterEach(cleanup);

describe("asked to find a note", () => {
  it("lists the notes, and offers no blank one", () => {
    show({});
    expect(options()).toEqual(["Coast walk"]);
  });

  it("offers what was typed after the matches", () => {
    show({ canCreatePage: true, titleToCreate: "Coast" });
    expect(options()).toEqual(["Coast walk", "Create CoastEnter"]);
  });
});

describe("asked for a new note", () => {
  it("starts one without a title at a press", () => {
    const props = show({ purpose: "new" });
    expect(screen.getByRole("heading", { name: "New note" })).toBeTruthy();
    expect(options()).toEqual(["Start without a titleEnter"]);
    screen.getByRole("option").click();
    expect(props.onCreateUntitled).toHaveBeenCalledOnce();
  });

  it("puts creating first, so Enter makes the note", () => {
    const props = show({ purpose: "new", canCreatePage: true, titleToCreate: "Coast" });
    expect(options()).toEqual(["Create CoastEnter", "Coast walk"]);
    screen.getAllByRole("option")[0].click();
    expect(props.onCreatePage).toHaveBeenCalledWith("Coast");
  });
});
