/// <reference types="vitest/globals" />

import { fireEvent, render } from "@testing-library/react";

import { FocusRings } from "@/components/FocusRings";

it("shows focus rings for the Tab key alone, until the next press", () => {
  const { unmount } = render(<FocusRings />);
  const isOn = () => "keyboard" in document.documentElement.dataset;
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
