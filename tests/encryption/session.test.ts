/// <reference types="vitest/globals" />

/** When the open keys are let go: by hand, after idle time, on leaving, and never without saving first. */

import { closeSession, IDLE_MS, isPicking, leaveApp, onBeforeClose, openSession, sessionKeys, subscribeSession, touchSession, whilePicking } from "@/lib/encryption/session";

vi.mock("@/lib/shared/logger", () => ({ logger: { error: () => {} } }));

const KEYS = new Map([["k", {} as CryptoKey]]);
const cleanups: (() => void)[] = [];
const before = (callback: () => unknown, purpose = "notes") => cleanups.push(onBeforeClose(purpose, callback));
const isOpen = () => sessionKeys("notes") !== null;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", new EventTarget());
  openSession("notes", KEYS);
});

afterEach(async () => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  await vi.advanceTimersByTimeAsync(3 * IDLE_MS);
  expect(isOpen()).toBe(false);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("closing", () => {
  it("tells listeners, and gives the same map while open", async () => {
    const listener = vi.fn();
    const stop = subscribeSession(listener);
    expect(sessionKeys("notes")).toBe(sessionKeys("notes"));
    expect(sessionKeys("notes")).toEqual(KEYS);
    await closeSession("notes");
    expect(sessionKeys("notes")).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    openSession("notes", KEYS);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("saves first, with the keys still open, once for two calls", async () => {
    const seen: boolean[] = [];
    before(async () => {
      await Promise.resolve();
      seen.push(isOpen());
    });
    await Promise.all([closeSession("notes"), closeSession("notes")]);
    expect(seen).toEqual([true]);
    expect(isOpen()).toBe(false);
  });

  it("closes though a save fails, and still runs the others", async () => {
    const other = vi.fn();
    before(() => {
      throw new Error("made up");
    });
    before(() => Promise.reject(new Error("made up")));
    before(other);
    await closeSession("notes");
    expect(other).toHaveBeenCalledOnce();
    expect(isOpen()).toBe(false);
  });

  it("closes though a save never ends", async () => {
    before(() => new Promise(() => {}));
    void closeSession("notes");
    await vi.advanceTimersByTimeAsync(9_000);
    expect(isOpen()).toBe(true);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(isOpen()).toBe(false);
  });

  it("leaves a session opened during the close", async () => {
    let saved = () => {};
    before(() => new Promise<void>((resolve) => (saved = resolve)));
    const closing = closeSession("notes");
    openSession("notes", KEYS);
    saved();
    await closing;
    expect(isOpen()).toBe(true);
    cleanups.splice(0).forEach((cleanup) => cleanup());
  });

  it("runs only the callbacks of its purpose, and none once removed", async () => {
    const other = vi.fn();
    const removed = vi.fn();
    before(other, "other");
    onBeforeClose("notes", removed)();
    await closeSession("notes");
    expect(other).not.toHaveBeenCalled();
    expect(removed).not.toHaveBeenCalled();
  });
});

describe("idle time", () => {
  it("closes after it, counted from the last touch", async () => {
    await vi.advanceTimersByTimeAsync(IDLE_MS - 1);
    touchSession();
    await vi.advanceTimersByTimeAsync(IDLE_MS - 1);
    expect(isOpen()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(isOpen()).toBe(false);
  });

  it.each([
    ["the page shows again", () => document.dispatchEvent(new Event("visibilitychange"))],
    ["the window gets focus", () => window.dispatchEvent(new Event("focus"))],
    ["something is touched", () => touchSession()],
  ])("closes by the clock when timers were frozen and %s", async (_, wake) => {
    vi.setSystemTime(Date.now() + IDLE_MS - 1);
    document.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
    expect(isOpen()).toBe(true);
    vi.setSystemTime(Date.now() + 1);
    wake();
    await vi.advanceTimersByTimeAsync(0);
    expect(isOpen()).toBe(false);
  });
});

describe("leaving the app", () => {
  it("closes every session", async () => {
    openSession("other", KEYS);
    await leaveApp();
    expect([sessionKeys("notes"), sessionKeys("other")]).toEqual([null, null]);
  });

  it("stays open for a picker, and for 2 s after", async () => {
    let pick = (_: string) => {};
    const picking = whilePicking(() => new Promise<string>((resolve) => (pick = resolve)));
    await leaveApp();
    await vi.advanceTimersByTimeAsync(IDLE_MS + 1);
    document.dispatchEvent(new Event("visibilitychange"));
    expect([isPicking(), isOpen()]).toEqual([true, true]);
    pick("photo");
    expect(await picking).toBe("photo");
    await vi.advanceTimersByTimeAsync(1_999);
    await leaveApp();
    expect([isPicking(), isOpen()]).toEqual([true, true]);
    await vi.advanceTimersByTimeAsync(1);
    expect(isPicking()).toBe(false);
    await leaveApp();
    expect(isOpen()).toBe(false);
  });

  it("stops counting a picker that fails", async () => {
    await expect(whilePicking(() => Promise.reject(new Error("made up")))).rejects.toThrow("made up");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(isPicking()).toBe(false);
  });

  it("doesn't stay open for a picker that never answers", async () => {
    let answer = () => {};
    const picking = whilePicking(() => new Promise<void>((resolve) => (answer = resolve)));
    await vi.advanceTimersByTimeAsync(2 * IDLE_MS);
    expect([isPicking(), isOpen()]).toEqual([false, false]);
    answer();
    await picking;
    expect(isPicking()).toBe(false);
  });
});
