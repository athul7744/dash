/// <reference types="vitest/globals" />

import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ prefetch: () => {} }) }));
vi.mock("@/components/command/CommandPaletteProvider", () => ({ useCommandPalette: () => () => {} }));

import { AppLinks } from "@/components/shell/AppBar";

it("draws Dash like the other apps: its icon, and its name once open", () => {
  const { rerender } = render(<AppLinks current="tasks" placement="bar" />);
  const dash = () => screen.getByRole("link", { name: "Dash" });
  expect(dash().querySelector("svg")).toBeTruthy();
  expect(dash().textContent).toBe("");
  expect(screen.getByRole("link", { name: "Tasks" }).textContent).toBe("Tasks.");
  rerender(<AppLinks current="home" placement="bar" />);
  expect(dash().querySelector("svg")).toBeTruthy();
  expect(dash().textContent).toBe("Dash.");
});
