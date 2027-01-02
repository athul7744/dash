import { fireEvent, render, screen, within } from "@testing-library/react";
import { Plus } from "lucide-react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ prefetch: vi.fn(), push: vi.fn() }), usePathname: () => "/tasks" }));
vi.mock("@/components/command/CommandPaletteProvider", () => ({ useCommandPalette: () => vi.fn() }));
vi.mock("@/components/LogViewerDialog", () => ({ LogViewerDialog: () => null }));

import { AppLinks, MoreMenu, PhoneAppBar } from "@/components/shell/AppBar";
import { MainButton } from "@/components/shell/MainButton";
import { OPEN_SETTINGS_EVENT } from "@/components/shell/open-settings";
import { APPS } from "@/lib/shared/apps";

describe("AppLinks", () => {
  it("links Dash and every app, and names only the current one", () => {
    render(<AppLinks current="tasks" placement="bar" />);
    const links = screen.getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/", ...APPS.map((app) => app.href)]);
    const current = links.filter((a) => a.getAttribute("aria-current") === "page");
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toBe("Tasks.");
    expect(screen.getByRole("link", { name: "Notes" }).textContent).toBe("");
  });

  it("marks nothing current on a place that is not an app", () => {
    render(<AppLinks placement="bar" />);
    expect(screen.getAllByRole("link").some((a) => a.hasAttribute("aria-current"))).toBe(false);
  });
});

describe("PhoneAppBar", () => {
  it("swaps the app links for a screen's tools but keeps the way home", () => {
    render(<PhoneAppBar tools={<button type="button">Undo</button>} />);
    expect(within(screen.getByRole("toolbar")).getByRole("button", { name: "Undo" })).toBeTruthy();
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/"]);
  });
});

describe("what steps aside for the keyboard", () => {
  const away = (slot: string) => document.querySelector(`[data-slot="${slot}"]`)!.hasAttribute("data-keyboard-away");

  it("is the app links and the main button, but not a screen's tools", () => {
    const { unmount } = render(<><PhoneAppBar current="tasks" /><MainButton action={{ label: "New", onClick: () => {} }} placement="phone" /></>);
    expect([away("app-bar"), away("main-button")]).toEqual([true, true]);
    unmount();
    render(<PhoneAppBar tools={<button type="button">Undo</button>} />);
    expect(away("app-bar")).toBe(false);
  });
});

describe("MainButton", () => {
  it("has two presses in one pill with a side, and steps aside whole", () => {
    const pressed: string[] = [];
    render(<MainButton action={{ label: "New note", onClick: () => pressed.push("note"), side: { label: "New folder", icon: Plus, onClick: () => pressed.push("folder") } }} placement="phone" />);
    const pill = document.querySelector("[data-slot=main-button]")!;
    expect(pill.hasAttribute("data-keyboard-away")).toBe(true);
    expect(within(pill as HTMLElement).getAllByRole("button")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "New folder" }));
    fireEvent.click(screen.getByRole("button", { name: "New note" }));
    expect(pressed).toEqual(["folder", "note"]);
  });
});

describe("MoreMenu", () => {
  it("opens the guide at the app it was asked from", async () => {
    render(<MoreMenu placement="phone" current="events" />);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect((await screen.findByRole("menuitem", { name: "How Dash works" })).getAttribute("href")).toBe("/guide#events");
  });

  it("has Settings on a desktop too, for a header too narrow for its own button", async () => {
    render(<MoreMenu placement="desktop" />);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect((await screen.findByRole("menuitem", { name: "Settings" })).className).toContain("lg:hidden");
  });

  it("lists the places that are not apps and opens Settings", async () => {
    const opened = vi.fn();
    window.addEventListener(OPEN_SETTINGS_EVENT, opened);
    render(<MoreMenu placement="phone" />);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    for (const [name, href] of [["Year", "/year"], ["Graph", "/graph"], ["Tags", "/tags"], ["Trash", "/trash"]]) {
      expect((await screen.findByRole("menuitem", { name })).getAttribute("href")).toBe(href);
    }
    fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
    expect(opened).toHaveBeenCalledTimes(1);
    window.removeEventListener(OPEN_SETTINGS_EVENT, opened);
  });
});
