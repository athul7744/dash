import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

/** The two things to do with many bookmarks, in the header. */
const h = vi.hoisted(() => ({ unsaved: [] as object[], saving: null as { done: number; total: number } | null, save: vi.fn(async () => 0), stop: vi.fn() }));
vi.mock("@/hooks/use-bookmarks", () => ({ useBookmarks: () => ({ bookmarks: [], isLoading: false }) }));
vi.mock("@/hooks/use-article", () => ({ useUnsavedArticles: () => h.unsaved, useSavingArticles: () => h.saving }));
vi.mock("@/lib/bookmarks/article", () => ({ saveArticles: h.save, savingArticles: { stop: h.stop } }));

import { BookmarkTools } from "@/components/bookmarks/BookmarkTools";
import { ToastProvider } from "@/components/toast/ToastProvider";

const show = () => render(<ToastProvider><BookmarkTools placement="desktop" /></ToastProvider>);
beforeEach(() => {
  vi.clearAllMocks();
  h.saving = null;
  h.unsaved = [{ id: "b1" }, { id: "b2" }];
});

it("saves every page that has no text yet, and says how it went", async () => {
  h.save.mockResolvedValue(1);
  show();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save 2 offline" })); });
  expect(h.save).toHaveBeenCalledWith(h.unsaved);
  expect(screen.getByText("Saving 2 articles. You can keep using Dash.")).toBeTruthy();
  expect(screen.getByText("1 page didn’t answer")).toBeTruthy();
});

it("can be stopped, and only offers sorting once all are saved", () => {
  h.saving = { done: 1, total: 2 };
  const { unmount } = show();
  fireEvent.click(screen.getByRole("button", { name: "Stop saving, 1 of 2" }));
  expect(h.stop).toHaveBeenCalled();
  unmount();
  h.saving = null;
  h.unsaved = [];
  show();
  expect(screen.queryByRole("button", { name: /Save/ })).toBeNull();
  expect(screen.getByRole("link", { name: "Sort one by one" }).getAttribute("href")).toBe("/bookmarks/sort");
});
