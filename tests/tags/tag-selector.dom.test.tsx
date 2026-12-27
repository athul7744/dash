/// <reference types="vitest/globals" />

/**
 * `TagSelector`: its trigger, which must carry the name its caller gives it on
 * either branch, and the list it opens — a popover on a desktop, a sheet on a
 * phone, with the same behaviour in both.
 */

import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { fireEvent, waitFor } from "@testing-library/react";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// cmdk scrolls its active row into view, which jsdom does not implement.
Element.prototype.scrollIntoView ??= () => {};

// The selector can create a tag, which reaches the PowerSync client — jsdom has
// no Worker, so the db module is stubbed.
vi.mock("@/lib/powersync/db", () => ({ db: { execute: vi.fn(), writeTransaction: vi.fn() } }));

vi.mock("@/hooks/use-tags", () => ({
  useAllTags: () => ({
    tags: [
      { id: "t1", name: "AI", color: "rose" },
      { id: "t2", name: "Health", color: "lime" },
    ],
    isLoading: false,
  }),
}));
vi.mock("@/hooks/use-tagged-items", () => ({
  useTagUsage: () => ({ usage: new Map([["t1", { total: 3, byKind: { task: 3 } }]]), isLoading: false }),
}));
const { createTag } = vi.hoisted(() => ({ createTag: vi.fn(async () => "new-id") }));
vi.mock("@/lib/tasks/tags", () => ({ createTag }));

import { TagSelector } from "@/components/tags/TagSelector";
import { ToastProvider } from "@/components/toast/ToastProvider";

let container: HTMLDivElement;
let root: Root;

const render = (element: React.ReactElement) => {
  act(() => {
    root.render(<ToastProvider>{element}</ToastProvider>);
  });
  return container;
};

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("TagSelector trigger", () => {
  it("carries the caller's aria-label on the default trigger", () => {
    const el = render(
      <TagSelector
        selectedTagIds={[]}
        onSelectedTagIdsChange={() => {}}
        triggerLabel="Add"
        triggerProps={{ "aria-label": "Add a tag to this event" }}
      />,
    );

    const trigger = el.querySelector("[aria-label='Add a tag to this event']");
    expect(trigger).not.toBeNull();
    expect(trigger?.textContent).toContain("Add");
  });

  it("keeps the label on a custom triggerContent too", () => {
    const el = render(
      <TagSelector
        selectedTagIds={[]}
        onSelectedTagIdsChange={() => {}}
        triggerContent={<span>Tags</span>}
        triggerProps={{ "aria-label": "Edit tags" }}
      />,
    );

    expect(el.querySelector("[aria-label='Edit tags']")).not.toBeNull();
  });
});

describe("the list", () => {
  const onChange = vi.fn();
  const open = (props: Partial<React.ComponentProps<typeof TagSelector>> = {}) => {
    const el = render(<TagSelector selectedTagIds={["t1"]} onSelectedTagIdsChange={onChange} {...props} />);
    act(() => (el.querySelector("button") as HTMLButtonElement).click());
  };
  const field = () => document.querySelector("[cmdk-input]") as HTMLInputElement;
  const rows = () => [...document.querySelectorAll("[cmdk-item]")].map((el) => el.textContent);
  const type = (value: string) => fireEvent.change(field(), { target: { value } });

  beforeEach(() => vi.clearAllMocks());

  it("says how much each tag is on, and which are picked", () => {
    open();
    expect(rows()).toEqual(["AIon 3 things, picked", "Healthnot used yet"]);
    expect(field().placeholder).toBe("Find or add a tag");
  });

  it("switches a tag on and off", () => {
    open();
    const [ai, health] = document.querySelectorAll("[cmdk-item]");
    fireEvent.click(health);
    expect(onChange).toHaveBeenLastCalledWith(["t1", "t2"]);
    fireEvent.click(ai);
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it("finds by name, not by the count beside it or the id behind it", () => {
    open();
    type("heal");
    expect(rows()[0]).toContain("Health");
    expect(rows()).not.toContain("AIon 3 things, picked");
    type("t2");
    expect(rows()).toEqual(["Create “t2”"]);
    type("things");
    expect(rows()).toEqual(["Create “things”"]);
  });

  it("adds a new tag once, however often Enter is pressed, and picks it", async () => {
    open();
    type("Garden");
    fireEvent.keyDown(field(), { key: "Enter" });
    fireEvent.keyDown(field(), { key: "Enter" });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(["t1", "new-id"]));
    expect(createTag).toHaveBeenCalledTimes(1);
    expect(createTag).toHaveBeenCalledWith("Garden");
    expect(field().value).toBe("");
  });

  it("does not offer a name that exists, whatever its case", () => {
    open();
    type("health");
    expect(rows()).toEqual(["Healthnot used yet"]);
  });

  it("only finds when the caller filters a list", () => {
    open({ allowCreate: false });
    type("Garden");
    expect(rows()).toEqual([]);
    expect(document.body.textContent).toContain("No tags found.");
  });

  it("stops at the limit", () => {
    open({ maxSelected: 1 });
    fireEvent.click(document.querySelectorAll("[cmdk-item]")[1]);
    expect(onChange).not.toHaveBeenCalled();
    type("Garden");
    expect(document.body.textContent).toContain("Tag limit reached.");
  });

  it("is a popover on a desktop and a titled sheet on a phone", () => {
    open();
    expect(document.querySelector("[data-slot='popover-content']")).not.toBeNull();
    expect(document.querySelector("[data-slot='dialog-content']")).toBeNull();
    act(() => root.unmount());

    root = createRoot(container);
    const desktop = window.matchMedia;
    window.matchMedia = (query) => ({ ...desktop(query), matches: true });
    try {
      open({ title: "Tags on this note" });
      expect(document.querySelector("[data-slot='dialog-title']")?.textContent).toBe("Tags on this note");
      expect(rows()).toHaveLength(2);
    } finally {
      window.matchMedia = desktop;
    }
  });

  it("follows the trigger with the picked tags, each a link to its page", () => {
    render(<TagSelector selectedTagIds={["t1"]} onSelectedTagIdsChange={onChange} />);
    const link = container.querySelector("a");
    expect(link?.getAttribute("href")).toBe("/tags/t1");
    expect(link?.closest("button")).toBeNull();
  });
});
