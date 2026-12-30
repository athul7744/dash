/// <reference types="vitest/globals" />

/** The trail of notes, as the presses, links and browser buttons that build it. */

import { act, cleanup, renderHook } from "@testing-library/react";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

// Nothing to read here: only the order of the moves.
vi.mock("@/lib/powersync/db", () => ({ db: { getAll: async () => [] } }));

import { useNotesNavigation } from "@/components/notes/page/useNotesNavigation";
import type { NotePageRow } from "@/hooks/use-notes";
import { usePageNavStack } from "@/hooks/use-page-nav-stack";

const PAGES = ["a", "b", "c"].map((id) => ({ id, title: id.toUpperCase() }) as NotePageRow);

function open(initial: string | null) {
  const view = renderHook(
    ({ pageId }: { pageId: string | null }) => {
      const navStack = usePageNavStack();
      const nav = useNotesNavigation({
        selectedPageId: pageId,
        navStack,
        allPages: PAGES,
        transitionToEditor: () => {},
        transitionToOverview: () => {},
      });
      return { ...nav, trail: navStack.stack.map((entry) => entry.title) };
    },
    { initialProps: { pageId: initial } },
  );
  /** Press something, then let the address follow. */
  const press = async (action: () => void, pageId: string | null) => {
    await act(async () => action());
    view.rerender({ pageId });
  };
  return { view, press, trail: () => view.result.current.trail };
}

beforeEach(() => {
  push.mockClear();
});
afterEach(() => {
  // The trail outlives the screen, so each test walks back to the list.
  cleanup();
  const { view } = open("a");
  view.rerender({ pageId: null });
  cleanup();
  sessionStorage.clear();
});

describe("useNotesNavigation", () => {
  it("starts with no trail from the list, and grows it page by page", async () => {
    const { view, press, trail } = open(null);
    await press(() => view.result.current.openPageById("a"), "a");
    expect(trail()).toEqual([]);
    await press(() => view.result.current.openPageById("b"), "b");
    await press(() => view.result.current.openPageById("c"), "c");
    expect(trail()).toEqual(["A", "B"]);
    expect(push).toHaveBeenLastCalledWith("/notes/c");
  });

  it("goes back to a step that is pressed, and to the list", async () => {
    const { view, press, trail } = open(null);
    await press(() => view.result.current.openPageById("a"), "a");
    await press(() => view.result.current.openPageById("b"), "b");
    await press(() => view.result.current.openPageById("c"), "c");
    await press(() => view.result.current.openCrumb("a"), "a");
    expect(trail()).toEqual([]);
    expect(push).toHaveBeenLastCalledWith("/notes/a");
    await press(() => view.result.current.openPageById("b"), "b");
    expect(trail()).toEqual(["A"]);
    await press(() => view.result.current.goToList(), null);
    expect(trail()).toEqual([]);
    expect(push).toHaveBeenLastCalledWith("/notes");
  });

  it("follows the browser's back button and links it didn't make", async () => {
    const { view, press, trail } = open(null);
    await press(() => view.result.current.openPageById("a"), "a");
    view.rerender({ pageId: "b" });
    expect(trail()).toEqual(["A"]);
    view.rerender({ pageId: "a" });
    expect(trail()).toEqual([]);
  });

  it("names the page that is open, not the last one the app opened", async () => {
    const { view, press } = open(null);
    await press(() => view.result.current.openPageById("a"), "a");
    await press(() => view.result.current.openPageById("b"), "b");
    view.rerender({ pageId: "a" });
    expect(view.result.current.currentPageTitle).toBe("A");
    // A page just created isn't among the pages yet, so its title travels with it.
    await press(() => view.result.current.openPageById("new", "Fresh"), "new");
    expect(view.result.current.currentPageTitle).toBe("Fresh");
  });

  it("keeps the trail through a reload, but not into another visit", async () => {
    const { view, press } = open(null);
    await press(() => view.result.current.openPageById("a"), "a");
    await press(() => view.result.current.openPageById("b"), "b");
    cleanup();
    const reloaded = open("b");
    expect(reloaded.trail()).toEqual(["A"]);
    cleanup();
    expect(open("c").trail()).toEqual([]);
  });
});
