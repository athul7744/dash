/// <reference types="vitest/globals" />

/** A task or a bookmark shown in a note: its card, and choosing which one goes in. */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ rows: [] as object[], card: vi.fn(), bookmarkCard: vi.fn(), bookmarks: [] as object[] }));

vi.mock("@powersync/react", () => ({ useQuery: () => ({ data: mocks.rows, isLoading: false }) }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/hooks/use-entity-tags", () => ({ useEntityTags: () => new Map([["t1", ["travel"]]]) }));
vi.mock("@/hooks/use-entity-image", () => ({ useEntityImages: () => new Map() }));
vi.mock("@/hooks/use-article", () => ({ useArticleWords: () => new Map([["b1", 900]]) }));
vi.mock("@/hooks/use-bookmarks", async (load) => ({ ...(await load<object>()), useBookmarks: () => ({ bookmarks: mocks.bookmarks }) }));
vi.mock("@/components/bookmarks/BookmarkCard", () => ({ BookmarkCard: (props: object) => (mocks.bookmarkCard(props), null) }));
vi.mock("@/components/tasks/TaskCard", () => ({ TaskCard: (props: object) => (mocks.card(props), null) }));

import { BookmarkEmbedCard } from "@/components/notes/editor/BookmarkEmbedCard";
import { BookmarkPrompt } from "@/components/notes/editor/BookmarkPrompt";
import { TaskEmbedCard } from "@/components/notes/editor/TaskEmbedCard";
import { TaskPrompt } from "@/components/notes/editor/TaskPrompt";
import { embedMarkdown, pourEmbeds, stowEmbeds } from "@/lib/notes/editor/entity-embed";

const task = (over: object = {}) => ({ id: "t1", title: "Buy rope", state: "pending", parent_id: null, due_date: null, ...over });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rows = [task()];
});
afterEach(cleanup);

describe("the task's card", () => {
  it("is the task's own card, with its subtasks and its tags", () => {
    mocks.rows = [task({ title: "Buy two ropes" }), task({ id: "s1", parent_id: "t1", state: "completed" }), task({ id: "s2", parent_id: "t1" })];
    render(<TaskEmbedCard id="t1" label="Buy rope" />);
    const card = mocks.card.mock.calls[0][0];
    expect(card.task.title).toBe("Buy two ropes");
    expect(card.subtasks.map((row: { id: string }) => row.id)).toEqual(["s1", "s2"]);
    expect(card.tagIds).toEqual(["travel"]);
  });

  it("keeps the title of one that is gone, with nothing to press", () => {
    mocks.rows = [];
    const view = render(<TaskEmbedCard id="t1" label="Buy rope" />);
    expect(view.container.textContent).toBe("Buy ropeDeleted");
    expect(screen.queryByRole("button")).toBeNull();
    expect(mocks.card).not.toHaveBeenCalled();
  });
});

describe("a task's card in a row", () => {
  const card = { type: "taskEmbed", attrs: { id: "t1", label: "Buy rope" } };
  const asLink = { type: "paragraph", attrs: { embed: "task" }, content: [{ type: "entityRef", attrs: { kind: "task", id: "t1", label: "Buy rope" } }] };

  it("is a line with a link, also inside a quote or a table, and comes back a card", () => {
    const quote = (inner: object) => [{ type: "blockquote", content: [{ type: "paragraph" }, inner] }];
    expect(stowEmbeds([card])).toEqual([asLink]);
    expect(stowEmbeds(quote(card))).toEqual(quote(asLink));
    expect(JSON.stringify(stowEmbeds(quote(card)))).not.toContain("taskEmbed");
    expect(pourEmbeds(quote(asLink))).toEqual(quote(card));
  });
});

describe("choosing a task", () => {
  const show = () => {
    const onCreate = vi.fn(), onPick = vi.fn();
    render(<TaskPrompt busy={false} onCreate={onCreate} onPick={onPick} />);
    return { onCreate, onPick, field: screen.getByRole("textbox") };
  };

  it("adds what was written on Enter, or takes the one the arrow reaches", () => {
    mocks.rows = [task(), task({ id: "t2", title: "Call Sam" })];
    const { onCreate, onPick, field } = show();
    fireEvent.change(field, { target: { value: "rope" } });
    expect(screen.queryByText("Call Sam")).toBeNull();
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onCreate).toHaveBeenCalledWith("rope");
    fireEvent.keyDown(field, { key: "ArrowDown" });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "t1", title: "Buy rope" }));
  });

  it("does nothing on Enter when there is nothing to choose", () => {
    mocks.rows = [];
    const { onCreate, onPick, field } = show();
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onCreate).not.toHaveBeenCalled();
    expect(onPick).not.toHaveBeenCalled();
  });
});

describe("a bookmark in a note", () => {
  const attrs = { id: "b1", label: "Knots", url: "https://knots.example/a" };

  it("is the bookmark's own card, with the length of its saved text", () => {
    mocks.rows = [{ id: "b1", content: JSON.stringify({ url: attrs.url, title: "Better knots" }) }];
    render(<BookmarkEmbedCard {...attrs} />);
    expect(mocks.bookmarkCard.mock.calls[0][0]).toMatchObject({ bookmark: { id: "b1", title: "Better knots" }, words: 900, showLinks: false });
  });

  it("leaves a link to the page once the bookmark is gone", () => {
    mocks.rows = [];
    render(<BookmarkEmbedCard {...attrs} />);
    expect(screen.getByRole("link", { name: "Knots" }).getAttribute("href")).toBe(attrs.url);
  });

  it("is stored as a line with a link and its address, and exports as a link", () => {
    const card = { type: "bookmarkEmbed", attrs };
    const row = [{ type: "paragraph", attrs: { embed: "bookmark", url: attrs.url }, content: [{ type: "entityRef", attrs: { kind: "bookmark", id: "b1", label: "Knots" } }] }];
    expect(stowEmbeds([card])).toEqual(row);
    expect(pourEmbeds(row)).toEqual([card]);
    expect(embedMarkdown(attrs)).toBe("[Knots](https://knots.example/a)");
  });

  it("offers a new one for an address, but the one that is there when it is already saved", () => {
    mocks.bookmarks = [{ id: "b1", title: "Knots", url: "https://www.knots.example/a/" }, { id: "b2", title: "Ropes", url: "https://ropes.example" }];
    const onCreate = vi.fn(), onPick = vi.fn();
    render(<BookmarkPrompt busy={false} onCreate={onCreate} onPick={onPick} />);
    const field = screen.getByRole("textbox");
    expect(field.getAttribute("inputmode")).toBe("url");
    const enter = (value: string) => {
      fireEvent.change(field, { target: { value } });
      fireEvent.keyDown(field, { key: "Enter" });
    };
    enter("rop");
    expect(onPick).toHaveBeenLastCalledWith(expect.objectContaining({ id: "b2" }));
    enter("knots.example/a");
    expect(onPick).toHaveBeenLastCalledWith(expect.objectContaining({ id: "b1" }));
    enter("nothing like it");
    expect(onPick).toHaveBeenCalledTimes(2);
    expect(onCreate).not.toHaveBeenCalled();
    enter("https://new.example");
    expect(onCreate).toHaveBeenCalledWith("https://new.example");
  });
});
