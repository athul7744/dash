import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  hero: { kind: "plan" as string, topTask: null as unknown, yesterdayKey: "2026-01-04", ready: true },
  execute: vi.fn(async () => undefined),
}));

vi.mock("@powersync/react", () => ({
  useQuery: (sql: string) => ({ data: sql.includes("FROM tasks") ? state.rows : [], isLoading: false }),
}));
vi.mock("@/lib/powersync/db", () => ({ db: { execute: state.execute } }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "user-1" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/" }));
vi.mock("@/components/AppHeader", () => ({ SearchHint: () => null }));
vi.mock("@/components/command/EntityPopup", () => ({ EntityPopup: () => null }));
vi.mock("@/hooks/use-hero-action", () => ({ useHeroAction: () => state.hero }));
vi.mock("@/hooks/use-moods", () => ({ useMoods: () => [{ id: "m1", label: "Good", color: "emerald", value: 4 }] }));

import { DashboardHero } from "@/components/dashboard/DashboardHero";
import { DayRing } from "@/components/dashboard/DayRing";
import { TodayTasks } from "@/components/dashboard/TodayTasks";
import { TodayTracking } from "@/components/dashboard/TodayTracking";
import { ToastProvider } from "@/components/toast/ToastProvider";
import type { TodayHours } from "@/hooks/use-today-hours";

const today = (over: Partial<TodayHours> = {}): TodayHours => ({
  hours: Array.from({ length: 24 }, (_, h) => (h < 8 ? "Sleep" : null)),
  summary: { dateKey: "2026-01-05", totalHours: 8, activities: [{ name: "Sleep", count: 8, hex: "" }] },
  colorMap: { Sleep: "slate" },
  now: new Date(2026, 0, 5, 9),
  isLoading: false,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  state.rows = [];
  state.hero = { kind: "plan", topTask: null, yesterdayKey: "2026-01-04", ready: true };
});

describe("DayRing", () => {
  it("fills logged hours in the activity's colour and leaves the rest plain", () => {
    const { container } = render(<DayRing {...today()}>Hello</DayRing>);
    const fills = [...container.querySelectorAll("path[data-activity]")].map((p) => p.getAttribute("fill"));
    expect(fills).toEqual(["var(--color-slate-600)", "var(--muted)"]);
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("8 of 24 hours logged");
  });

  it("does not call hours empty while they are still loading", () => {
    const { container } = render(<DayRing {...today({ isLoading: true })}>Hello</DayRing>);
    expect(container.querySelector("path[data-activity]")).toBeNull();
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("loading");
  });
});

describe("DashboardHero", () => {
  const show = () => render(<DashboardHero today={today()} onOpenSearch={vi.fn()} />);

  it("asks about today and still offers the nudge", () => {
    show();
    expect(screen.getByRole("group", { name: "How's today?" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Plan your day" })).toBeTruthy();
  });

  it("asks about yesterday instead, late at night", () => {
    state.hero = { ...state.hero, kind: "moodYesterday" };
    show();
    expect(screen.getByRole("group", { name: "How was yesterday?" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "How's today?" })).toBeNull();
  });

  it("does not repeat the mood when the mood is the nudge, and waits for the signals", () => {
    state.hero = { ...state.hero, kind: "mood" };
    const view = show();
    expect(screen.getAllByRole("group")).toHaveLength(1);
    view.unmount();
    state.hero = { ...state.hero, ready: false };
    show();
    expect(screen.queryByRole("group")).toBeNull();
  });
});

describe("TodayTracking", () => {
  it("shows the total and each activity", () => {
    render(<TodayTracking today={today()} />);
    expect(screen.getByText("Sleep 8h").className).toContain("bg-slate-600");
    expect(screen.queryByText("You haven't logged today.")).toBeNull();
  });

  it("says nothing is logged only once it knows", () => {
    const none = { summary: { dateKey: "", totalHours: 0, activities: [] } };
    const view = render(<TodayTracking today={today({ ...none, isLoading: true })} />);
    expect(screen.queryByText("You haven't logged today.")).toBeNull();
    view.rerender(<TodayTracking today={today(none)} />);
    expect(screen.getByText("You haven't logged today.")).toBeTruthy();
  });
});

describe("TodayTasks", () => {
  const show = () => render(<ToastProvider><TodayTasks /></ToastProvider>);
  const task = (id: string, due: string) => ({ id, title: `Task ${id}`, state: "pending", due_date: due });

  it("counts what is upcoming and what does not fit", () => {
    state.rows = [
      ...["1", "2", "3", "4", "5", "6"].map((id) => task(id, "2020-01-01T00:00:00Z")),
      task("later", "2999-01-01T00:00:00Z"),
    ];
    show();
    expect(screen.getAllByRole("button", { name: "Mark complete" })).toHaveLength(5);
    expect(screen.getByText("+1 more due")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Today's tasks" })).getByText("upcoming", { exact: false }).textContent).toContain("1");
  });

  it("lists what is due today, and doesn't count it as upcoming", () => {
    state.rows = [task("now", new Date().toISOString())];
    show();
    expect(screen.getByText("Task now")).toBeTruthy();
    expect(screen.queryByText("upcoming", { exact: false })).toBeNull();
  });

  it("adds a task on Enter and says so, since it has no date to show it by", async () => {
    show();
    const input = screen.getByRole("textbox", { name: "Add a task" }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: " Buy bread " } });
    await act(async () => { fireEvent.keyDown(input, { key: "Enter" }); });
    expect(state.execute).toHaveBeenCalledTimes(1);
    expect((state.execute.mock.calls[0] as unknown[])[1]).toContain("Buy bread");
    expect(input.value).toBe("");
    expect(await screen.findByText("Task added")).toBeTruthy();
  });
});
