import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ prefetch: vi.fn(), push: vi.fn() }), usePathname: () => "/tasks" }));
vi.mock("@/components/command/CommandPaletteProvider", () => ({ useCommandPalette: () => vi.fn() }));
vi.mock("@/components/LogViewerDialog", () => ({ LogViewerDialog: () => null }));

import { AppLinks, MoreMenu, PhoneAppBar } from "@/components/shell/AppBar";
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

describe("MoreMenu", () => {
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
