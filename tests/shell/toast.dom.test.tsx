import { useEffect } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ToastProvider, useToast, type ToastOptions } from "@/components/toast/ToastProvider";

let raise: (opts: ToastOptions) => void = () => {};

function Raiser() {
  const { toast } = useToast();
  useEffect(() => {
    raise = toast;
  }, [toast]);
  return null;
}

const kindOf = (message: string) => screen.getByText(message).closest("[data-kind]")?.getAttribute("data-kind");
const lift = () => document.documentElement.style.getPropertyValue("--toast-lift");

beforeEach(() => {
  vi.useFakeTimers();
  render(<ToastProvider><Raiser /></ToastProvider>);
});
afterEach(() => vi.useRealTimers());

describe("toasts", () => {
  it("reads an undoable one as removed, a plain one as done, and takes a kind when given", () => {
    act(() => {
      raise({ message: "Deleted", actionLabel: "Undo" });
      raise({ message: "Saved" });
      raise({ message: "Broken", kind: "failed" });
    });
    expect(kindOf("Deleted")).toBe("gone");
    expect(kindOf("Saved")).toBe("done");
    expect(kindOf("Broken")).toBe("failed");
  });

  it("runs the action once and closes", async () => {
    const onAction = vi.fn();
    act(() => raise({ message: "Deleted", actionLabel: "Undo", onAction }));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onAction).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(screen.queryByText("Deleted")).toBeNull();
  });

  it("keeps three at most, dropping the oldest", async () => {
    act(() => ["one", "two", "three", "four"].forEach((message) => raise({ message, duration: 60_000 })));
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(screen.queryByText("one")).toBeNull();
    for (const message of ["two", "three", "four"]) expect(screen.getByText(message)).toBeTruthy();
  });

  it("leaves an undo up longer than a confirmation", async () => {
    act(() => {
      raise({ message: "Saved" });
      raise({ message: "Deleted", actionLabel: "Undo" });
    });
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(screen.queryByText("Saved")).toBeNull();
    expect(screen.getByText("Deleted")).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(3500));
    expect(screen.queryByText("Deleted")).toBeNull();
  });

  it("lifts the main button while one is showing and lets it down after", async () => {
    expect(lift()).toBe("");
    act(() => raise({ message: "Saved" }));
    expect(lift()).toMatch(/^\d+px$/);
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(lift()).toBe("");
  });
});
