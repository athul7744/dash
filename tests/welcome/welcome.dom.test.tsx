import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  used: 0,
  answer: undefined as object | undefined,
  tried: {} as Record<string, number>,
  loading: false,
  synced: true,
  addStarters: vi.fn(async () => ({ activities: 5, moods: 5 })),
  addExamples: vi.fn(async () => true),
  removeSet: vi.fn(async () => {}),
  examples: 0,
  capture: vi.fn(),
  setTheme: vi.fn(),
}));

vi.mock("@powersync/react", () => ({
  useStatus: () => ({ hasSynced: h.synced }),
  useQuery: (sql: string) => ({
    data: h.loading ? [] : sql === "STARTER_SET" ? [{ examples: h.examples, removable: h.examples }] : sql.includes("AS task") ? [h.tried] : sql.includes("AS used") ? [sql.startsWith("SELECT 0") ? { asked: 0, used: 0 } : h.answer ?? { asked: 1, used: h.used }] : [],
    isLoading: h.loading,
  }),
}));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), back: vi.fn() }), usePathname: () => "/" }));
vi.mock("next-themes", () => ({ useTheme: () => ({ theme: "system", setTheme: h.setTheme }) }));
vi.mock("@/lib/tracker/starters", () => ({ addStarters: h.addStarters, missingStarters: () => ({ activities: [], moods: [] }) }));
vi.mock("@/lib/shared/starter-set", () => ({ STARTER_SET_SQL: "STARTER_SET", addExamples: h.addExamples, removeStarterSet: h.removeSet }));
vi.mock("@/components/capture/CaptureProvider", () => ({ useCapture: () => h.capture }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));

import GuidePage from "@/app/guide/page";
import { GetStarted } from "@/components/dashboard/GetStarted";
import { ToastProvider } from "@/components/toast/ToastProvider";
import { Welcome } from "@/components/welcome/Welcome";
import { clearRememberedQueries } from "@/hooks/use-cached-query";
import { useFirstRun } from "@/hooks/use-first-run";
import { APPS } from "@/lib/shared/apps";
import { GUIDE } from "@/lib/shared/guide";

const stage = () => localStorage.getItem("first-run");
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const title = () => screen.getByRole("heading", { level: 1 }).textContent;

beforeEach(() => {
  localStorage.clear();
  clearRememberedQueries();
  vi.clearAllMocks();
  Object.assign(h, { used: 0, answer: undefined, tried: {}, loading: false, synced: true, examples: 0 });
});
afterEach(() => vi.useRealTimers());

describe("what the home screen opens on", () => {
  const first = () => renderHook(() => useFirstRun());

  it("welcomes a device with nothing in it", () => {
    expect(first().result.current).toBe("welcome");
    expect(stage()).toBeNull();
  });

  it("welcomes nobody where Dash is in use", () => {
    h.loading = true;
    const { result, rerender } = first();
    expect(result.current).toBe("asking");
    expect(stage()).toBeNull();
    Object.assign(h, { loading: false, used: 1 });
    document.body.setAttribute("data-maybe-new", "");
    rerender();
    expect(result.current).toBe("dashboard");
    expect(stage()).toBe("done");
    // Coming back to Dash later loads with its own outline.
    expect(document.body.hasAttribute("data-maybe-new")).toBe(false);
  });

  it("does not take an account that hasn't synced yet for an empty one", () => {
    h.synced = false;
    const { result, rerender } = first();
    expect(result.current).toBe("asking");
    // Just synced: the answer from before is still there for a moment.
    Object.assign(h, { synced: true, answer: { asked: 0, used: 0 } });
    rerender();
    expect(result.current).toBe("asking");
    expect(stage()).toBeNull();
    h.answer = undefined;
    rerender();
    expect(result.current).toBe("welcome");
  });

  it("shows the dashboard after 8 seconds with no sync, and no loader again once it comes", () => {
    vi.useFakeTimers();
    h.synced = false;
    const { result, rerender } = first();
    act(() => vi.advanceTimersByTime(7999));
    expect(result.current).toBe("asking");
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe("dashboard");
    Object.assign(h, { synced: true, answer: { asked: 0, used: 0 } });
    rerender();
    expect(result.current).toBe("dashboard");
    Object.assign(h, { answer: undefined, used: 1 });
    rerender();
    expect(result.current).toBe("dashboard");
    expect(stage()).toBe("done");
  });

  it("stays when something is saved meanwhile, and never comes back", () => {
    const { result, rerender } = first();
    h.used = 1;
    rerender();
    expect(result.current).toBe("welcome");
    localStorage.setItem("first-run", "done");
    h.used = 0;
    expect(first().result.current).toBe("dashboard");
  });
});

describe("the welcome", () => {
  const show = () => render(<ToastProvider><Welcome /></ToastProvider>);

  it("has a page for each app's ways in, then the starter set and the look", async () => {
    show();
    expect(title()).toBe("Hi, welcome to Dash");
    press("Show me around");
    for (const name of ["Know what to do next", "See where your hours go", "Every day has a page", "Write it down, link it up", "Keep what is worth keeping", "Remember the last time", "See how it all connects"]) {
      expect(title()).toBe(name);
      press("Next");
    }
    press("Get started");
    expect(within(screen.getByRole("list", { name: "Activities" })).getByText("Exercise")).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Moods" })).getByText("Great")).toBeTruthy();
    press("Add this set");
    press("Dark");
    expect(h.setTheme).toHaveBeenCalledWith("dark");
    expect(h.addStarters).not.toHaveBeenCalled();
    await act(async () => press("Open Dash"));
    expect(h.addStarters).toHaveBeenCalledTimes(1);
    expect(h.addExamples).toHaveBeenCalledTimes(1);
    expect(stage()).toBe("starting");
  });

  it("can be skipped, and adds nothing that was turned down or asks for it again", () => {
    show();
    press("Skip the tour");
    press("Start empty");
    press("Open Dash");
    expect(h.addStarters).not.toHaveBeenCalled();
    expect(localStorage.getItem("starters-declined")).toBe("1");
    expect(stage()).toBe("starting");
  });

  it("goes back a page on Escape", () => {
    const { container } = show();
    const page = container.querySelector<HTMLElement>("[data-app]")!;
    press("Show me around");
    fireEvent.keyDown(page, { key: "Escape" });
    expect(title()).toBe("Hi, welcome to Dash");
  });

  it("does not answer the starter set with a swipe or an arrow key", () => {
    const { container } = show();
    press("Skip the tour");
    fireEvent.keyDown(container.querySelector("[data-app]")!, { key: "ArrowRight" });
    expect(title()).toBe("Start with a ready-made set?");
  });

  it("says so when the set can't be added", async () => {
    h.addStarters.mockRejectedValueOnce(new Error("no"));
    show();
    press("Skip the tour");
    press("Add this set");
    await act(async () => press("Open Dash"));
    expect(screen.getByText("Couldn't add the starter set. Settings has it.")).toBeTruthy();
  });
});

describe("the Get started list", () => {
  it("shows only after the welcome", () => {
    const { container } = render(<ToastProvider><GetStarted /></ToastProvider>);
    expect(container.textContent).toBe("");
  });

  it("ticks what has been done, opens the rest where it is done, and hides for good", () => {
    localStorage.setItem("first-run", "starting");
    h.tried = { task: 1, hours: 0, mood: 1, note: 0, kept: 0, event: 0, tag: 0, link: 0 };
    const { container } = render(<ToastProvider><GetStarted /></ToastProvider>);
    expect(screen.getByText("2 of 8")).toBeTruthy();
    expect(screen.getAllByRole("img", { name: "Done" })).toHaveLength(2);
    expect(screen.getByRole("link", { name: /Write a note/ }).getAttribute("href")).toBe("/notes?new=1");
    fireEvent.click(screen.getByRole("button", { name: /Keep a link/ }));
    expect(h.capture).toHaveBeenCalledTimes(1);
    press("Hide this list");
    expect(container.textContent).toBe("");
    expect(stage()).toBe("done");
  });

  it("offers to remove the examples only while there are some", async () => {
    localStorage.setItem("first-run", "starting");
    const { unmount } = render(<ToastProvider><GetStarted /></ToastProvider>);
    expect(screen.queryByRole("button", { name: "Remove the examples" })).toBeNull();
    unmount();
    clearRememberedQueries();
    h.examples = 9;
    render(<ToastProvider><GetStarted /></ToastProvider>);
    press("Remove the examples");
    fireEvent.click(await screen.findByRole("button", { name: "Remove it all" }));
    expect(await screen.findByText("Starter set removed.")).toBeTruthy();
    expect(h.removeSet).toHaveBeenCalledTimes(1);
  });

  it("says when all is done", () => {
    localStorage.setItem("first-run", "starting");
    h.tried = { task: 1, hours: 1, mood: 1, note: 1, kept: 1, event: 1, tag: 1, link: 1 };
    render(<ToastProvider><GetStarted /></ToastProvider>);
    expect(screen.getByText("8 of 8")).toBeTruthy();
    expect(screen.getByRole("region", { name: "You know your way around" })).toBeTruthy();
  });
});

describe("the guide", () => {
  it("has a part for every app, with one way in at least and nothing said twice", () => {
    for (const { id } of APPS) expect(GUIDE.find((part) => part.id === id)?.tips.length, id).toBeGreaterThan(0);
    for (const { id, tips } of GUIDE) expect(new Set(tips.map((tip) => tip.name)).size, id).toBe(tips.length);
  });

  it("gives each part the id its links point at, and opens its app", () => {
    const { container } = render(<GuidePage />);
    for (const { id } of GUIDE) expect(container.querySelector(`section#${id}`), id).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open Tracker" }).getAttribute("href")).toBe("/tracker/week");
  });
});
