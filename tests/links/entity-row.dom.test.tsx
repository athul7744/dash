/// <reference types="vitest/globals" />

/**
 * A cross-app entity as a list row.
 *
 * The point of the component is that a row is openable and wears its kind, so
 * that's what's asserted: a click reaches the same `OPEN_ENTITY_EVENT` an inline
 * `[[ ]]` chip fires (the palette provider listens for it), and a kind that only
 * navigates stays a real anchor so middle-click still works.
 */

import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Flag } from "lucide-react";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/link", () => ({
  // Next calls onNavigate for a plain press only.
  default: ({ href, children, onNavigate, ...rest }: { href: string; children: React.ReactNode; onNavigate?: (event: { preventDefault: () => void }) => void }) =>
    React.createElement("a", { href, onClick: (event: React.MouseEvent) => onNavigate?.(event), ...rest }, children),
}));

import { OPEN_ENTITY_EVENT, type OpenEntityDetail } from "@/components/links/EntityRefNode";
import { EntityList, EntityRow } from "@/components/links/EntityRow";

let container: HTMLDivElement;
let root: Root;

const render = (ui: React.ReactElement) => {
  act(() => {
    root.render(ui);
  });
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

describe("EntityRow", () => {
  it("opens its target the way a reference chip does", () => {
    const opened: OpenEntityDetail[] = [];
    const listener = (event: Event) => opened.push((event as CustomEvent<OpenEntityDetail>).detail);
    window.addEventListener(OPEN_ENTITY_EVENT, listener as EventListener);

    render(
      <EntityRow kind="task" id="task-1">
        Buy milk
      </EntityRow>,
    );

    const button = container.querySelector("button");
    expect(button).not.toBeNull();
    act(() => {
      button!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    window.removeEventListener(OPEN_ENTITY_EVENT, listener as EventListener);
    expect(opened).toEqual([{ kind: "task", id: "task-1" }]);
  });

  it("stays a link when the kind navigates", () => {
    // A note is reached by URL, so the row has to keep an href — dispatching
    // would open it in this tab only, losing middle-click and open-in-new-tab.
    render(
      <EntityRow kind="note" id="page-1" href="/notes/page-1">
        Project
      </EntityRow>,
    );

    expect(container.querySelector("button")).toBeNull();
    expect(container.querySelector("a")?.getAttribute("href")).toBe("/notes/page-1");
  });

  it("opens a note the way its chip does on a plain press, and leaves a day to its link", () => {
    const opened: OpenEntityDetail[] = [];
    const listener = (event: Event) => opened.push((event as CustomEvent<OpenEntityDetail>).detail);
    window.addEventListener(OPEN_ENTITY_EVENT, listener as EventListener);
    const press = () => {
      const click = new MouseEvent("click", { bubbles: true, cancelable: true });
      act(() => void container.querySelector("a")!.dispatchEvent(click));
      return click.defaultPrevented;
    };

    render(<EntityRow kind="note" id="page-1" href="/notes/page-1">Project</EntityRow>);
    expect(press()).toBe(true);
    render(<EntityRow kind="day" id="day-1" href="/day/2026-12-30">A day</EntityRow>);
    expect(press()).toBe(false);

    window.removeEventListener(OPEN_ENTITY_EVENT, listener as EventListener);
    expect(opened).toEqual([{ kind: "note", id: "page-1" }]);
  });

  it("shows the kind's own icon rather than one the surface chose", () => {
    // Every kind renders an svg; what matters is that it comes from the shared
    // map, so a row can't drift from the chip for the same entity.
    for (const kind of ["task", "bookmark", "quote", "event", "day"] as const) {
      render(
        <EntityRow kind={kind} id="x">
          Something
        </EntityRow>,
      );
      expect(container.querySelector("svg"), kind).not.toBeNull();
    }
  });

  it("strikes through what is already done", () => {
    render(
      <EntityRow kind="task" id="task-1" done trailing="done">
        Buy milk
      </EntityRow>,
    );
    expect(container.querySelector(".line-through")?.textContent).toBe("Buy milk");
  });
});

describe("EntityList", () => {
  it("holds its rows in one card, each in its own app's accent, with a second line", () => {
    render(
      <EntityList>
        <li><EntityRow kind="task" id="t1" detail="Due today">Water plants</EntityRow></li>
        <li><EntityRow kind="day" id="h1" tile={{ app: "year", icon: Flag }} href="/day/2026-12-26">A day</EntityRow></li>
      </EntityList>,
    );
    const list = container.querySelector("ul[data-slot='entity-list']")!;
    expect(list.querySelectorAll("li")).toHaveLength(2);
    expect([...list.querySelectorAll("[data-app]")].map((el) => el.getAttribute("data-app"))).toEqual(["tasks", "year"]);
    expect(list.textContent).toContain("Due today");
  });
});
