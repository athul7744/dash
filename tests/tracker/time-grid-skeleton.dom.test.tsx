import { act, render } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { TimeGridSkeleton } from "@/components/tracker/TimeGridSkeleton";

/** Which day columns of the phone layout are the wide one. */
const wideColumns = (root: HTMLElement) =>
  [...root.querySelectorAll(".sm\\:hidden > div")].slice(1).flatMap((column, day) => (column.className.includes("w-[122px]") ? [day] : []));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 8, 23, 12) }));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("widens today's column when it is first drawn in the browser", () => {
  expect(wideColumns(render(<TimeGridSkeleton />).container)).toEqual([2]);
});

it("leaves the build day out of prerendered HTML, and does not move on hydration", () => {
  const complained = vi.spyOn(console, "error").mockImplementation(() => {});
  const container = document.createElement("div");
  container.innerHTML = renderToString(<TimeGridSkeleton />);
  expect(wideColumns(container)).toEqual([]);

  vi.setSystemTime(new Date(2026, 8, 25, 12));
  let root: ReturnType<typeof hydrateRoot>;
  act(() => void (root = hydrateRoot(container, <TimeGridSkeleton />)));
  expect(wideColumns(container)).toEqual([]);
  expect(complained).not.toHaveBeenCalled();
  act(() => root.unmount());
});
