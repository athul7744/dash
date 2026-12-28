import { act, render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ theme: "light" }));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: h.theme }) }));

import { SystemBarColor } from "@/components/shell/SystemBarColor";

const bars = () => [...document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((meta) => [meta.content, meta.getAttribute("media")]);
const Screen = ({ panel, page }: { panel?: string; page: string }) => (
  <div style={{ backgroundColor: page }}>
    <SystemBarColor />
    {panel ? <section style={{ backgroundColor: panel }}><SystemBarColor media="(max-width: 639px)" /></section> : null}
  </div>
);
const frame = () => act(() => vi.advanceTimersByTime(20));

beforeEach(() => {
  vi.useFakeTimers();
  h.theme = "light";
  document.head.innerHTML = '<meta name="theme-color" content="phone">';
});

it("puts the page's colour first, and a panel's before it while the panel is there", () => {
  const { rerender, unmount } = render(<Screen page="rgb(1, 1, 1)" />);
  frame();
  expect(bars()).toEqual([["rgb(1, 1, 1)", null], ["phone", null]]);
  rerender(<Screen page="rgb(1, 1, 1)" panel="rgb(2, 2, 2)" />);
  frame();
  expect(bars()[0]).toEqual(["rgb(2, 2, 2)", "(max-width: 639px)"]);
  rerender(<Screen page="rgb(1, 1, 1)" />);
  frame();
  expect(bars()).toEqual([["rgb(1, 1, 1)", null], ["phone", null]]);
  unmount();
  expect(bars()).toEqual([["phone", null]]);
});

it("follows Dash's own theme, and keeps the panel first", () => {
  const { rerender } = render(<Screen page="rgb(1, 1, 1)" panel="rgb(2, 2, 2)" />);
  frame();
  h.theme = "dark";
  rerender(<Screen page="rgb(8, 8, 8)" panel="rgb(9, 9, 9)" />);
  frame();
  expect(bars().map(([content]) => content)).toEqual(["rgb(9, 9, 9)", "rgb(8, 8, 8)", "phone"]);
});
