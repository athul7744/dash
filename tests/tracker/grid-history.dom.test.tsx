/// <reference types="vitest/globals" />

/** Undo and redo of painted hours and moods: what one step is, and what it puts back. */
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";

import { useGridHistory, useUndoKeys } from "@/hooks/use-grid-history";
import { hourCellKey, localDateKey } from "@/lib/tracker/day-keys";

const DAY = new Date(2026, 8, 21);
const KEY = "2026-09-21";

function setup() {
  const cells = new Map<string, string | null>();
  const ratings = new Map<string, number>();
  const grid = {
    ratings,
    setCell: vi.fn(async (day: Date, hour: number, _existing: unknown, activity: string | null) => void cells.set(hourCellKey(localDateKey(day), hour), activity)),
    rateDay: vi.fn((dateKey: string, score: number | null) => void (score === null ? ratings.delete(dateKey) : ratings.set(dateKey, score))),
  };
  const onShow = vi.fn();
  const { result } = renderHook(() => useGridHistory(grid, onShow));
  const at = (hour: number) => cells.get(hourCellKey(KEY, hour)) ?? null;
  const paint = (hours: number[], activity: string | null) =>
    act(() => {
      result.current.startStroke();
      for (const hour of hours) result.current.setCell(DAY, hour, at(hour) ? { activityName: at(hour)! } : undefined, activity);
    });
  return { grid, onShow, ratings, at, paint, history: () => result.current };
}

it("takes a whole stroke back at once, to what each hour held", () => {
  const { at, paint, history } = setup();
  paint([3], "Sleep");
  paint([3, 4, 5], "Work");
  act(() => history().undo());
  expect([at(3), at(4), at(5)]).toEqual(["Sleep", null, null]);
  act(() => history().undo());
  expect(at(3)).toBeNull();
  expect(history()).toMatchObject({ canUndo: false, canRedo: true });
  act(() => history().redo());
  act(() => history().redo());
  expect([at(3), at(4), at(5)]).toEqual(["Work", "Work", "Work"]);
});

it("makes no step of a stroke that changes nothing", () => {
  const { paint, history } = setup();
  paint([3], null);
  expect(history().canUndo).toBe(false);
});

it("forgets what was undone once something new is painted", () => {
  const { paint, history } = setup();
  paint([3], "Work");
  act(() => history().undo());
  paint([8], "Work");
  expect(history().canRedo).toBe(false);
});

it("takes back a mood, set, changed or cleared", () => {
  const { ratings, history } = setup();
  act(() => history().setRating(KEY, 3));
  act(() => history().setRating(KEY, 5));
  act(() => history().setRating(KEY, 5));
  expect(ratings.has(KEY)).toBe(false);
  act(() => history().undo());
  expect(ratings.get(KEY)).toBe(5);
  act(() => history().undo());
  expect(ratings.get(KEY)).toBe(3);
  act(() => history().undo());
  expect(ratings.has(KEY)).toBe(false);
});

it("says which day a step was on, and takes steps made elsewhere", () => {
  const { paint, history, onShow } = setup();
  const step = { undo: vi.fn(), redo: vi.fn() };
  paint([3], "Work");
  act(() => history().record(step));
  act(() => history().undo());
  expect(step.undo).toHaveBeenCalledTimes(1);
  expect(onShow).not.toHaveBeenCalled();
  act(() => history().undo());
  expect(onShow).toHaveBeenCalledWith(KEY);
});

it("lets a slow step finish before the next, and goes on after one that fails", async () => {
  const { history } = setup();
  const order: string[] = [];
  let finish = () => {};
  const slow = {
    undo: () => new Promise<void>((resolve) => {
      finish = () => {
        order.push("undone");
        resolve();
      };
    }),
    redo: async () => {
      order.push("redone");
      throw new Error("full");
    },
  };
  act(() => history().record(slow));
  act(() => history().undo());
  act(() => history().redo());
  expect(order).toEqual([]);
  await act(async () => finish());
  expect(order).toEqual(["undone", "redone"]);
  act(() => history().undo());
  await act(async () => finish());
  expect(order).toEqual(["undone", "redone", "undone"]);
});

it("answers the keys, but not in a text field", () => {
  const undo = vi.fn();
  const redo = vi.fn();
  function Keys() {
    useUndoKeys({ undo, redo });
    return <input aria-label="name" />;
  }
  render(<Keys />);
  fireEvent.keyDown(screen.getByLabelText("name"), { key: "z", ctrlKey: true });
  expect(undo).not.toHaveBeenCalled();
  fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
  expect([undo.mock.calls.length, redo.mock.calls.length]).toEqual([1, 0]);
  fireEvent.keyDown(document.body, { key: "Z", metaKey: true, shiftKey: true });
  fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
  expect([undo.mock.calls.length, redo.mock.calls.length]).toEqual([1, 2]);
});
