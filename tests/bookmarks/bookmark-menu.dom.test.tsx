import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

/** Saving one bookmark's text from its own menu. */
const h = vi.hoisted(() => ({ save: vi.fn(async (): Promise<number | null> => 300), push: vi.fn() }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push }) }));
vi.mock("@/lib/bookmarks/article", async (load) => ({ ...(await load<object>()), saveArticle: h.save }));
vi.mock("@/components/events/EventLogNow", () => ({ EventComposeDialog: () => null }));

import { BookmarkMenu } from "@/components/bookmarks/BookmarkParts";
import { ToastProvider } from "@/components/toast/ToastProvider";

const bookmark = { id: "b1", title: "On kettles", url: "https://example.com", note: "", favorite: false, unread: true, addedAt: "", sortRank: "a" };
const open = async (words?: number) => {
  render(<ToastProvider><BookmarkMenu bookmark={bookmark} image={null} words={words} busy={false} onRefetch={() => {}} /></ToastProvider>);
  fireEvent.click(screen.getByRole("button", { name: "More actions" }));
  await screen.findByRole("menuitem", { name: "Read in Dash" });
};
beforeEach(() => vi.clearAllMocks());

it("saves it, and then offers to read it", async () => {
  await open();
  await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Save offline" })); });
  expect(h.save).toHaveBeenCalledWith("b1", "https://example.com");
  expect(screen.getByText("Article saved")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Read" }));
  expect(h.push).toHaveBeenCalledWith("/read/b1");
});

it.each([[0, "Dash found no article on this page"], [null, "The page didn’t answer"]])("says why it couldn't (%s)", async (found, words) => {
  h.save.mockResolvedValueOnce(found);
  await open();
  await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Save offline" })); });
  expect(screen.getByText(words)).toBeTruthy();
});

it("isn't offered for one that is saved", async () => {
  await open(300);
  expect(screen.queryByRole("menuitem", { name: "Save offline" })).toBeNull();
});
