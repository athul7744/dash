/// <reference types="vitest/globals" />

import { fireEvent, render } from "@testing-library/react";

import { FocusRings } from "@/components/FocusRings";

it("leaves the mark that a phone's keyboard is up, which hides the add button", () => {
  render(<FocusRings />);
  document.documentElement.toggleAttribute("data-keyboard", true);
  fireEvent.pointerDown(window);
  expect(document.documentElement.hasAttribute("data-keyboard")).toBe(true);
  document.documentElement.removeAttribute("data-keyboard");
});

it("shows focus rings for the Tab key alone, until the next press", () => {
  const { unmount } = render(<FocusRings />);
  const isOn = () => "tabbing" in document.documentElement.dataset;
  expect(isOn()).toBe(false);
  fireEvent.keyDown(window, { key: "a" });
  expect(isOn()).toBe(false);
  fireEvent.keyDown(window, { key: "Tab" });
  expect(isOn()).toBe(true);
  fireEvent.pointerDown(window);
  expect(isOn()).toBe(false);
  fireEvent.keyDown(window, { key: "Tab" });
  unmount();
  expect(isOn()).toBe(false);
});
