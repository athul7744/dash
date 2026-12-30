/// <reference types="vitest/globals" />

/** A task shown in a note: its card, and choosing which task goes in. */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ rows: [] as object[], card: vi.fn() }));

vi.mock("@powersync/react", () => ({ useQuery: () => ({ data: mocks.rows, isLoading: false }) }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/hooks/use-entity-tags", () => ({ useEntityTags: () => new Map([["t1", ["travel"]]]) }));
vi.mock("@/components/tasks/TaskCard", () => ({ TaskCard: (props: object) => (mocks.card(props), null) }));

import { TaskEmbedCard } from "@/components/notes/editor/TaskEmbedNode";
import { TaskPrompt } from "@/components/notes/editor/TaskPrompt";
import { pourTaskEmbeds, stowTaskEmbeds } from "@/lib/notes/editor/task-embed";

const task = (over: object = {}) => ({ id: "t1", title: "Buy rope", state: "pending", parent_id: null, due_date: null, ...over });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rows = [task()];
});
afterEach(cleanup);

describe("the task's card", () => {
  it("is the task's own card, with its subtasks and its tags", () => {
    mocks.rows = [task({ title: "Buy two ropes" }), task({ id: "s1", parent_id: "t1", state: "completed" }), task({ id: "s2", parent_id: "t1" })];
    render(<TaskEmbedCard taskId="t1" label="Buy rope" />);
    const card = mocks.card.mock.calls[0][0];
    expect(card.task.title).toBe("Buy two ropes");
    expect(card.subtasks.map((row: { id: string }) => row.id)).toEqual(["s1", "s2"]);
    expect(card.tagIds).toEqual(["travel"]);
  });

  it("keeps the title of one that is gone, with nothing to press", () => {
    mocks.rows = [];
    const view = render(<TaskEmbedCard taskId="t1" label="Buy rope" />);
    expect(view.container.textContent).toBe("Buy ropeDeleted");
    expect(screen.queryByRole("button")).toBeNull();
    expect(mocks.card).not.toHaveBeenCalled();
  });
});

describe("a task's card in a row", () => {
  const card = { type: "taskEmbed", attrs: { taskId: "t1", label: "Buy rope" } };
  const asLink = { type: "paragraph", attrs: { embed: "task" }, content: [{ type: "entityRef", attrs: { kind: "task", id: "t1", label: "Buy rope" } }] };

  it("is a line with a link, also inside a quote or a table, and comes back a card", () => {
    const quote = (inner: object) => [{ type: "blockquote", content: [{ type: "paragraph" }, inner] }];
    expect(stowTaskEmbeds([card])).toEqual([asLink]);
    expect(stowTaskEmbeds(quote(card))).toEqual(quote(asLink));
    expect(JSON.stringify(stowTaskEmbeds(quote(card)))).not.toContain("taskEmbed");
    expect(pourTaskEmbeds(quote(asLink))).toEqual(quote(card));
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
