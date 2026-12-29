/// <reference types="vitest/globals" />

/** Coming back to Dash: the hero knows at once what it knew before. */

import { renderHook } from "@testing-library/react";

const h = vi.hoisted(() => ({ loading: false }));
vi.mock("@powersync/react", () => ({ useQuery: () => ({ data: h.loading ? [] : [{ id: "x", n: 1 }], isLoading: h.loading }) }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/hooks/use-current-user-id", () => ({ useCurrentUserId: () => "00000000-0000-4000-8000-000000000001" }));

import { useHeroAction } from "@/hooks/use-hero-action";

afterEach(() => void vi.useRealTimers());

it("is ready on the first render, minutes later", () => {
  vi.useFakeTimers({ now: new Date(2026, 5, 15, 14, 5, 10) });
  const first = renderHook(() => useHeroAction());
  expect(first.result.current.ready).toBe(true);
  first.unmount();

  h.loading = true;
  vi.setSystemTime(new Date(2026, 5, 15, 14, 48, 32));
  expect(renderHook(() => useHeroAction()).result.current.ready).toBe(true);
});
