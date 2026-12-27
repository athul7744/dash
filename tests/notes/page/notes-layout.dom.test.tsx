/// <reference types="vitest/globals" />

/** What the pages panel shows, and that hiding it is remembered. */

import { act, cleanup, renderHook } from "@testing-library/react";

import { useNotesLayoutState } from "@/components/notes/page/useNotesLayoutState";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("useNotesLayoutState", () => {
  it("shows the panel until it is hidden, and keeps it hidden next time", () => {
    const first = renderHook(() => useNotesLayoutState());
    expect(first.result.current.showDesktopPagesPanel).toBe(true);
    act(() => first.result.current.setShowDesktopPagesPanel(false));
    expect(first.result.current.showDesktopPagesPanel).toBe(false);
    first.unmount();
    expect(renderHook(() => useNotesLayoutState()).result.current.showDesktopPagesPanel).toBe(false);
  });

  it("opens several tags at once", () => {
    const { result } = renderHook(() => useNotesLayoutState());
    act(() => result.current.toggleTagGroup("a"));
    act(() => result.current.toggleTagGroup("b"));
    expect([...result.current.openTagKeys]).toEqual(["a", "b"]);
    act(() => result.current.toggleTagGroup("a"));
    expect([...result.current.openTagKeys]).toEqual(["b"]);
  });

  it("reads a broken setting as shown", () => {
    localStorage.setItem("notes.desktop-panels", "{");
    expect(renderHook(() => useNotesLayoutState()).result.current.showDesktopPagesPanel).toBe(true);
  });
});
