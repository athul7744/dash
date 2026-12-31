import { act, Suspense, type ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const loading = vi.hoisted(() => new Promise<never>(() => {}));

// The state of a first visit: the screen's code is still on its way.
vi.mock("@/components/notes/page/NotesWorkspace", () => ({ NotesWorkspace: () => { throw loading; } }));
vi.mock("@/components/tracker/TrackerWorkspace", () => ({ TrackerWorkspace: () => { throw loading; } }));
vi.mock("@/components/tags/TagsSurface", () => ({ TagsSurface: () => { throw loading; } }));

import NotesLayout from "@/app/notes/layout";
import TagsLayout from "@/app/tags/layout";
import TrackerLayout from "@/app/tracker/layout";

it.each<[string, (props: { children: ReactNode }) => ReactNode]>([
  ["Notes", NotesLayout],
  ["Tracker", TrackerLayout],
  ["Tags", TagsLayout],
])("%s never puts an empty screen up while it loads", async (_name, Layout) => {
  await act(async () => {
    render(<Suspense fallback="still waiting"><Layout>{null}</Layout></Suspense>);
  });
  expect(screen.getByText("still waiting")).toBeTruthy();
});
