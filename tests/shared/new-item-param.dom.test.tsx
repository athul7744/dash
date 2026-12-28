import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({ usePathname: () => "/tasks", useSearchParams: () => new URLSearchParams(h.search) }));

import { useNewItemParam } from "@/hooks/use-new-item-param";

beforeEach(() => { vi.useFakeTimers(); h.search = ""; window.history.replaceState(null, "", "/tasks?new=1"); });

it("fires once for each arrival, also when the page stays mounted", () => {
  const onNew = vi.fn();
  h.search = "new=1";
  const { rerender } = renderHook(() => useNewItemParam(() => onNew(), true));
  rerender();
  expect(onNew).toHaveBeenCalledTimes(1);
  act(() => void vi.runAllTimers());
  expect(window.location.pathname + window.location.search).toBe("/tasks");
  h.search = ""; rerender();
  h.search = "new=1"; rerender();
  expect(onNew).toHaveBeenCalledTimes(2);
});
