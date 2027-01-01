/// <reference types="vitest/globals" />

/** The way back: to the screen before, else to the one above. */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ back: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => h }));
vi.mock("@/components/SyncIndicator", () => ({ SyncIndicator: () => <span>Connected</span> }));
vi.mock("@/components/shell/AppBar", () => ({ MoreMenu: () => null, AppLinks: () => null, PhoneAppBar: () => null }));

import { PhoneTitleRow } from "@/components/AppHeader";
import { BackLink } from "@/components/shell/BackLink";
import { graphApp } from "@/lib/shared/destinations";

const came = (canGoBack: boolean) => vi.stubGlobal("navigation", { canGoBack });
const press = () => fireEvent.click(screen.getByRole("button", { name: "Back" }));
beforeEach(() => {
  h.back.mockReset();
  h.push.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each([["phone", <PhoneTitleRow key="p" app={graphApp} back="/notes" />], ["desktop", <BackLink key="d" to="/notes" />]])("%s: goes to the screen before, or up when there is none", (_, button) => {
  render(button);
  came(true);
  press();
  expect([h.back.mock.calls.length, h.push.mock.calls.length]).toEqual([1, 0]);
  came(false);
  press();
  expect(h.push).toHaveBeenCalledWith("/notes");
  expect(h.back).toHaveBeenCalledOnce();
});

it("runs what it is given instead, without leaving the screen", () => {
  const close = vi.fn();
  render(<PhoneTitleRow app={graphApp} back={close} />);
  press();
  expect(close).toHaveBeenCalledOnce();
  expect(h.back).not.toHaveBeenCalled();
});

it("shows the connection where there is nowhere to go back to", () => {
  render(<PhoneTitleRow app={graphApp} />);
  expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
  expect(screen.getByText("Connected")).toBeTruthy();
});
