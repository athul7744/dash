/// <reference types="vitest/globals" />

/**
 * `SelectedTagPills` is the read-only half of a tag control: it resolves ids to
 * pills in their own colours, each a link to everything with that tag, except
 * where a link can't go.
 *
 * The `max` cap exists for a compact row (a highlight's line on the Day
 * surface), where showing all of them would wrap the row: it must still say how
 * many it is hiding, or a tag would vanish silently.
 */

import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/hooks/use-tags", () => ({
  useAllTags: () => ({
    tags: [
      { id: "t1", name: "AI", color: "rose" },
      { id: "t2", name: "Health", color: "lime" },
      { id: "t3", name: "Books", color: "sky" },
    ],
    isLoading: false,
  }),
}));

import { SelectedTagPills } from "@/components/tags/SelectedTagPills";
import { PlainTagPills } from "@/components/tags/TagPill";
import { TagPillStrip } from "@/components/tags/TagPillStrip";

let container: HTMLDivElement;
let root: Root;

const render = (element: React.ReactElement) => {
  act(() => {
    root.render(element);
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

describe("SelectedTagPills", () => {
  it("renders each tag in its own colour, in id order", () => {
    render(<SelectedTagPills tagIds={["t1", "t3"]} />);
    const pills = [...container.querySelectorAll("span")];

    expect(pills.map((p) => p.textContent)).toEqual(["AI", "Books"]);
    expect(pills[0].className).toContain("bg-rose-100");
    expect(pills[1].className).toContain("bg-sky-100");
  });

  it("caps at `max` and counts the rest instead of dropping them silently", () => {
    render(<SelectedTagPills tagIds={["t1", "t2", "t3"]} max={2} />);
    const pills = [...container.querySelectorAll("span")].map((p) => p.textContent);

    expect(pills).toEqual(["AI", "Health", "+1"]);
  });

  it("shows no counter when nothing is hidden", () => {
    render(<SelectedTagPills tagIds={["t1", "t2"]} max={2} />);
    const pills = [...container.querySelectorAll("span")].map((p) => p.textContent);

    expect(pills).toEqual(["AI", "Health"]);
  });

  it("renders nothing for no tags, or for ids whose tag is gone", () => {
    expect(render(<SelectedTagPills tagIds={[]} />).textContent).toBe("");
    expect(render(<SelectedTagPills tagIds={["missing"]} />).textContent).toBe("");
  });
});

describe("where a pill leads", () => {
  const TAGS = [{ id: "t1", name: "AI", color: "rose" }];
  const links = () => [...container.querySelectorAll("a")];

  it("opens its tag's page, without setting off the card around it", () => {
    const onCard = vi.fn();
    render(<div onClick={onCard}><SelectedTagPills tagIds={["t1"]} /></div>);
    const [link] = links();
    expect(link.getAttribute("href")).toBe("/tags/t1");
    expect(link.getAttribute("aria-label")).toBe("Everything tagged AI");
    link.addEventListener("click", (event) => event.preventDefault());
    act(() => link.click());
    expect(onCard).not.toHaveBeenCalled();
  });

  it("is plain in a compact row, where asked, and inside a control", () => {
    render(<SelectedTagPills tagIds={["t1"]} max={2} />);
    expect(links()).toHaveLength(0);
    render(<SelectedTagPills tagIds={["t1"]} max={2} linked />);
    expect(links()).toHaveLength(1);
    render(<SelectedTagPills tagIds={["t1"]} linked={false} />);
    expect(links()).toHaveLength(0);
    render(<PlainTagPills value><SelectedTagPills tagIds={["t1"]} /><TagPillStrip tags={TAGS} /></PlainTagPills>);
    expect(links()).toHaveLength(0);
    expect(container.textContent).toContain("AI");
  });

  it("is a link in a strip too", () => {
    render(<TagPillStrip tags={TAGS} />);
    expect(links().map((link) => link.getAttribute("href"))).toEqual(["/tags/t1"]);
  });
});
