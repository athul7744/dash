/// <reference types="vitest/globals" />

/**
 * What painting writes. A drag asks for several hours between two renders, and each
 * has to reach the database: a write is dropped only when a later one for the same
 * hour overtook it, never because React had not caught up yet.
 */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// One array for every render: the hook compares its rows by identity.
const { executed, updated, rows, saved, query } = vi.hoisted(() => ({
  query: { data: null as unknown[] | null, isLoading: false, isStale: false },
  executed: vi.fn(),
  updated: vi.fn(),
  rows: [] as unknown[],
  // What the database holds, whether or not the watched query has caught up.
  saved: { logs: [] as unknown[], rating: null as unknown },
}));

vi.mock("@/lib/powersync/db", () => ({ 
  db: { execute: vi.fn(), writeTransaction: vi.fn(), getAll: async () => saved.logs, getOptional: async () => saved.rating },
 }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "u1" }));
vi.mock("@/lib/shared/haptics", () => ({ haptic: () => {} }));
vi.mock("@/hooks/use-moods", () => ({ useMoods: () => rows }));
vi.mock("@powersync/react", () => ({ useQuery: () => ({ data: rows, isLoading: false }) }));
vi.mock("@/hooks/use-cached-query", () => ({
  useCachedQuery: () => ({ data: query.data ?? rows, isLoading: query.isLoading, isStale: query.isStale }),
}));
vi.mock("@/lib/shared/debounced-update", () => ({
  cancelExecute: vi.fn(),
  cancelUpdate: vi.fn(),
  debouncedExecute: executed,
  debouncedUpdate: updated,
}));

import { useTimeGrid, type TimeGridModel } from "@/hooks/use-time-grid";

const DAY = new Date(2026, 8, 21);
const DAYS = [DAY];

let container: HTMLDivElement;
let root: Root;
let grid: TimeGridModel;

function Probe({ days = DAYS }: { days?: Date[] }) {
  // eslint-disable-next-line react-hooks/globals -- the test reads the hook's result from outside
  grid = useTimeGrid(days);
  return null;
}

beforeEach(() => {
  query.isStale = false;
  query.data = null;
  query.isLoading = false;
  rows.length = 0;
  executed.mockClear();
  updated.mockClear();
  saved.logs = [];
  saved.rating = null;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<Probe />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const inserted = () => executed.mock.calls.map(([, params]) => [params[2], params[3]]);

it("writes every hour of a drag, though no render came between them", async () => {
  await act(async () => {
    for (const hour of [3, 4, 5]) void grid.setCell(DAY, hour, undefined, "Work");
  });
  expect(inserted()).toEqual([
    ["Work", "2026-09-21T03:00:00.000Z"],
    ["Work", "2026-09-21T04:00:00.000Z"],
    ["Work", "2026-09-21T05:00:00.000Z"],
  ]);
  expect([...grid.data.values()].map((cell) => cell.activityName)).toEqual(["Work", "Work", "Work"]);
});

it.each(["isLoading", "isStale"] as const)("clears an hour on another day while going there, as undo does, and never shows it again (%s)", async (waiting) => {
  const other = new Date(2026, 8, 14);
  const log = { id: "log1", activity_name: "Work", start_timestamp: "2026-09-14T03:00:00.000Z" };
  saved.logs = [log];
  query[waiting] = true;
  await act(async () => {
    void grid.setCell(other, 3, { activityName: "Work" }, null);
    root.render(<Probe days={[other]} />);
  });
  expect(executed.mock.calls).toEqual([["DELETE FROM time_logs WHERE id = ?", ["log1"], "time-log:log1"]]);
  // Its rows come in before the delete has run.
  query[waiting] = false;
  query.data = [log];
  act(() => root.render(<Probe days={[other]} />));
  expect(grid.data.get("2026-09-14|03")?.activityName ?? null).toBeNull();
});

it("drops a write that a later one for the same hour overtook", async () => {
  await act(async () => {
    void grid.setCell(DAY, 3, undefined, "Work");
    void grid.setCell(DAY, 3, { activityName: "Work" }, null);
  });
  expect(inserted()).toEqual([]);
  expect(grid.data.size).toBe(0);
});

describe("while the last days' rows are still showing", () => {
  // As synced: the same instant, not spelt as this app writes it.
  const LOG = { id: "log1", activity_name: "Sleep", start_timestamp: "2026-09-21T03:00:00+00:00" };

  it("paints over the hour's saved row and adds no second one", async () => {
    saved.logs = [LOG];
    await act(async () => void grid.setCell(DAY, 3, undefined, "Work"));
    expect(executed).not.toHaveBeenCalled();
    expect(updated).toHaveBeenCalledWith("log1", "activity_name", "Work", "time_logs");
    expect(grid.data.get("2026-09-21|03")).toEqual({ id: "log1", activityName: "Work" });
  });

  it("still adds a row for an hour beside a saved one", async () => {
    saved.logs = [LOG];
    await act(async () => void grid.setCell(DAY, 4, undefined, "Work"));
    expect(inserted()).toEqual([["Work", "2026-09-21T04:00:00.000Z"]]);
  });

  it("clears the saved row when the hour is painted and then erased", async () => {
    saved.logs = [LOG];
    await act(async () => void grid.setCell(DAY, 3, undefined, "Work"));
    await act(async () => void grid.setCell(DAY, 3, { activityName: "Work" }, null));
    expect(executed.mock.calls).toEqual([["DELETE FROM time_logs WHERE id = ?", ["log1"], "time-log:log1"]]);
  });

  it("rates over the day's saved mood and adds no second one", async () => {
    saved.rating = { id: "r1", score: 2 };
    await act(async () => void grid.setRating("2026-09-21", 4));
    expect(executed).not.toHaveBeenCalled();
    expect(updated).toHaveBeenCalledWith("r1", "score", 4, "daily_ratings");
    expect(grid.ratings.get("2026-09-21")).toBe(4);
  });
});

it("adds a new row for an hour whose loaded row has since been deleted", async () => {
  const loaded = { id: "log1", activity_name: "Sleep", start_timestamp: "2026-09-21T03:00:00.000Z" };
  rows.push(loaded);
  act(() => root.unmount());
  root = createRoot(container);
  act(() => root.render(<Probe />));
  expect(grid.data.get("2026-09-21|03")?.id).toBe("log1");

  await act(async () => void grid.setCell(DAY, 3, { id: "log1", activityName: "Sleep" }, "Work"));
  expect(updated).not.toHaveBeenCalled();
  expect(inserted()).toEqual([["Work", "2026-09-21T03:00:00.000Z"]]);
});
