/// <reference types="vitest/globals" />

/** Which way a screen comes in and leaves. */

import { render } from "@testing-library/react";

const h = vi.hoisted(() => ({ path: "/", seen: [] as { enter?: string; exit?: string; name?: string; share?: string }[] }));
vi.mock("next/navigation", () => ({ usePathname: () => h.path }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  ViewTransition: ({ children, ...props }: { children: React.ReactNode }) => {
    h.seen.push(props);
    return children;
  },
}));

import { ScreenTransition } from "@/components/motion/ScreenTransition";

it.each([
  ["/", "screen"],
  ["/tasks", "screen"],
  ["/tracker/mood", "screen"], // a view of the app, not something inside it
  ["/day/2026-01-05", "screen-inside"],
  ["/events/abc", "screen-inside"],
])("%s moves as %s", (path, motion) => {
  h.path = path;
  h.seen.length = 0;
  render(<ScreenTransition>x</ScreenTransition>);
  expect(h.seen).toEqual([{ enter: motion, exit: motion, default: "none" }]);
});
