import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ capture: vi.fn(), search: vi.fn(), path: "/", query: "", router: { push: vi.fn(), prefetch: vi.fn() } }));

vi.mock("@powersync/react", () => ({ useQuery: () => ({ data: [], isLoading: false }), useStatus: () => ({}) }));
vi.mock("@/lib/powersync/db", () => ({ db: { execute: vi.fn() } }));
vi.mock("next/navigation", () => ({
  useRouter: () => mocks.router,
  usePathname: () => mocks.path,
  useSearchParams: () => new URLSearchParams(mocks.query),
}));
vi.mock("@/components/SyncIndicator", () => ({ SyncIndicator: () => <span>synced</span> }));
vi.mock("@/components/SettingsDialog", () => ({ SettingsDialog: () => <div data-testid="settings-dialog" /> }));
vi.mock("@/components/capture/CaptureProvider", () => ({ useCapture: () => mocks.capture }));
vi.mock("@/components/command/CommandPaletteProvider", () => ({ useCommandPalette: () => mocks.search }));
vi.mock("@/hooks/use-events", () => ({ useEventMaterializer: vi.fn() }));
vi.mock("@/hooks/use-today-hours", () => ({ useTodayHours: () => ({}) }));
vi.mock("@/components/dashboard/DashboardHero", () => ({ DashboardHero: () => <div data-testid="hero" /> }));
vi.mock("@/components/dashboard/DashboardQuote", () => ({ DashboardQuote: () => <i data-testid="section">quote</i> }));
vi.mock("@/components/dashboard/DashboardBookmarks", () => ({ DashboardBookmarks: () => <i data-testid="section">revisit</i> }));
vi.mock("@/components/dashboard/TodayTasks", () => ({ TodayTasks: () => <i data-testid="section">tasks</i> }));
vi.mock("@/components/dashboard/TodayTracking", () => ({ TodayTracking: () => <i data-testid="section">tracked</i> }));
vi.mock("@/components/dashboard/DashboardJournal", () => ({ DashboardJournal: () => <i data-testid="section">journal</i> }));

vi.mock("@/components/skeletons/DashboardLoadingSkeleton", () => ({ DashboardLoadingSkeleton: () => <div>dash skeleton</div> }));
vi.mock("@/components/skeletons/TasksLoadingSkeleton", () => ({ TasksLoadingSkeleton: () => <div>tasks skeleton</div> }));
vi.mock("@/components/skeletons/TagsLoadingSkeleton", () => ({ TagsLoadingSkeleton: ({ mode }: { mode: string }) => <div>tags {mode}</div> }));
vi.mock("@/components/skeletons/YearLoadingSkeleton", () => ({ YearLoadingSkeleton: () => <div>year skeleton</div> }));
vi.mock("@/components/skeletons/TrashLoadingSkeleton", () => ({ TrashLoadingSkeleton: () => <div>trash skeleton</div> }));

import Home from "@/app/page";
import { AppBootSkeleton } from "@/components/AppBootSkeleton";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.path = "/";
  mocks.query = "";
  localStorage.setItem("first-run", "done");
});

describe("the dashboard page", () => {
  it("stacks its sections in order under the hero", () => {
    render(<Home />);
    expect(screen.getByTestId("hero")).toBeTruthy();
    expect(screen.getAllByTestId("section").map((s) => s.textContent)).toEqual(["quote", "revisit", "tasks", "tracked", "journal"]);
  });

  it("opens Capture for the installed app's shortcut, and not otherwise", () => {
    render(<Home />);
    expect(mocks.capture).not.toHaveBeenCalled();
    cleanup();
    mocks.query = "new=1";
    render(<Home />);
    expect(mocks.capture).toHaveBeenCalledTimes(1);
  });

  it("scrolls to the sections from the arrow under the hero", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    const scrolled: Element[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this); };
    render(<Home />);
    fireEvent.click(screen.getByRole("button", { name: "Show today's cards" }));
    Element.prototype.scrollIntoView = original;
    vi.unstubAllGlobals();
    expect(scrolled).toHaveLength(1);
    expect(scrolled[0].contains(screen.getAllByTestId("section")[0])).toBe(true);
    expect(scrolled[0].contains(screen.getByTestId("hero"))).toBe(false);
  });

  it("mounts at most one Settings dialog, so one press opens one", () => {
    render(<Home />);
    expect(screen.queryAllByTestId("settings-dialog").length).toBeLessThanOrEqual(1);
  });

  it("captures from the phone header", () => {
    render(<Home />);
    for (const button of screen.getAllByRole("button", { name: /Capture/ })) fireEvent.click(button);
    expect(mocks.capture).toHaveBeenCalledTimes(2);
  });
});

describe("AppBootSkeleton", () => {
  it.each([
    ["/", "dash skeleton"],
    ["/tasks", "tasks skeleton"],
    ["/tags", "tags index"],
    ["/tags/abc", "tags tag"],
    ["/year", "year skeleton"],
    ["/trash", "trash skeleton"],
  ])("draws %s in its own shape", (path, text) => {
    mocks.path = path;
    render(<AppBootSkeleton />);
    expect(screen.getByText(text)).toBeTruthy();
  });

  it("holds the loader beside the dashboard's outline, for a device that may be new", () => {
    render(<AppBootSkeleton />);
    expect(screen.getByText("dash skeleton").closest("[class*='maybe-new:hidden']")).toBeTruthy();
    expect(screen.getByRole("status", { name: "Loading" }).closest("[class*='maybe-new:block']")).toBeTruthy();
  });

  it("does not flash the dashboard on a route with no shape of its own", () => {
    for (const path of ["/login", "/share"]) {
      mocks.path = path;
      const { container } = render(<AppBootSkeleton />);
      expect(container.textContent).toContain("Dash");
      expect(screen.queryByText("dash skeleton")).toBeNull();
      cleanup();
    }
  });
});
