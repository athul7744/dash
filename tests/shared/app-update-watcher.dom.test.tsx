import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ offer: () => {}, applyUpdate: vi.fn(async () => {}) }));
vi.mock("@/lib/shared/app-update", () => ({
  applyUpdate: h.applyUpdate,
  checkForUpdate: async () => false,
  hasUnsavedWork: () => false,
  shouldUpdateSilently: () => false,
  updateIsWaiting: async () => false,
  watchForUpdate: (offer: () => void) => {
    h.offer = offer;
    return () => {};
  },
}));

import { AppUpdateWatcher } from "@/components/AppUpdateWatcher";
import { ToastProvider } from "@/components/toast/ToastProvider";

const MESSAGE = "A new version is ready.";
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  render(<ToastProvider><AppUpdateWatcher /></ToastProvider>);
});
afterEach(() => vi.useRealTimers());

it("offers a new version for twenty seconds, then lets it go and can ask again", async () => {
  act(() => h.offer());
  expect(screen.getByText(MESSAGE).closest("[data-kind]")?.getAttribute("data-kind")).toBe("update");
  await wait(19_000);
  expect(screen.getByText(MESSAGE)).toBeTruthy();
  await wait(2_000);
  expect(screen.queryByText(MESSAGE)).toBeNull();
  act(() => h.offer());
  expect(screen.getByText(MESSAGE)).toBeTruthy();
});

it("never stacks two offers, and reloads when told to", () => {
  act(() => {
    h.offer();
    h.offer();
  });
  expect(screen.getAllByText(MESSAGE)).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Reload" }));
  expect(h.applyUpdate).toHaveBeenCalledTimes(1);
});
