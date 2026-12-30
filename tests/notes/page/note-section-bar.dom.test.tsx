/// <reference types="vitest/globals" />

/** The heading pinned over the text. jsdom has no layout, so the test gives each part its place. */

import { act, cleanup, render } from "@testing-library/react";

import { NoteSectionBar, SECTION_BAR_PX } from "@/components/notes/page/NoteSectionBar";

const HEIGHT = 30;
let scrolled = 0;

beforeEach(() => {
  scrolled = 0;
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("requestAnimationFrame", (run: () => void) => { run(); return 0; });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function show() {
  const scroller = document.createElement("div");
  scroller.innerHTML = `<div class="note-sheet"><div class="ProseMirror">${[["One", 100], ["Two", 500], ["Folded", 0]].map(([name, at]) => `<div class="note-block-content"><h2 data-at="${at}">${name}</h2></div>`).join("")}</div></div>`;
  document.body.appendChild(scroller);
  const place = (element: Element, top: number, height: number) => {
    element.getBoundingClientRect = () => new DOMRect(0, height ? top - scrolled : 0, 300, height);
  };
  scroller.querySelectorAll("h2").forEach((heading) => place(heading, Number(heading.dataset.at), Number(heading.dataset.at) ? HEIGHT : 0));
  place(scroller.querySelector(".ProseMirror")!, 80, 900);
  const { container } = render(<NoteSectionBar scrollRef={{ current: scroller }} />);
  const bar = container.querySelector("button")!.parentElement!;
  const at = (top: number) => {
    scrolled = top;
    act(() => { scroller.dispatchEvent(new Event("scroll")); });
    return bar.style.visibility === "visible" ? [bar.textContent, bar.style.transform] : null;
  };
  return at;
}

it("names the part being read, once its heading has gone", () => {
  const at = show();
  expect(at(0)).toBeNull();
  expect(at(110)).toBeNull();
  expect(at(200)).toEqual(["One", "translateY(0px)"]);
  expect(at(600)).toEqual(["Two", "translateY(0px)"]);
});

it("is pushed out by the next heading, and gone past the end of the text", () => {
  const at = show();
  expect(at(500 - 15)).toEqual(["One", `translateY(${15 - SECTION_BAR_PX}px)`]);
  expect(at(505)).toBeNull();
  expect(at(1200)).toBeNull();
});
