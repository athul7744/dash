import { logger as log } from "@/lib/shared/logger";

/** The keys that are open now, in memory only: a reload or a restart closes everything. */

export const IDLE_MS = 5 * 60_000;

/** Coming back from a picker can look like leaving the app once more. */
const AFTER_PICKING_MS = 2_000;

/** Some web views never say that a picker was cancelled, and that mustn't keep the keys open for good. */
const PICKING_MAX_MS = 2 * IDLE_MS;

/** A save that never ends mustn't either. */
const SAVE_WAIT_MS = 10_000;

interface Session {
  keys: ReadonlyMap<string, CryptoKey>;
  closing: Promise<void> | null;
}

const sessions = new Map<string, Session>();
const listeners = new Set<() => void>();
const beforeClose = new Map<string, Set<() => unknown>>();
const pickers = new Set<{ since: number }>();

let lastTouch = 0;
let pickedUntil = 0;
let idleTimer: ReturnType<typeof setTimeout> | undefined;

const notify = () => [...listeners].forEach((listener) => listener());

const closeAll = async () => {
  await Promise.all([...sessions.keys()].map(closeSession));
};

/** By the clock, since timers stop while the phone sleeps. */
const idleTooLong = () => !isPicking() && Date.now() - lastTouch >= IDLE_MS;

function closeIfIdle() {
  if (sessions.size > 0 && idleTooLong()) void closeAll();
}

function startTimer() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => (isPicking() ? startTimer() : void closeAll()), IDLE_MS);
}

function restartIdle() {
  if (sessions.size === 0) return;
  lastTouch = Date.now();
  startTimer();
}

function watch(on: boolean) {
  if (typeof window === "undefined") return;
  const change = on ? "addEventListener" : "removeEventListener";
  document[change]("visibilitychange", closeIfIdle);
  window[change]("focus", closeIfIdle);
}

export function openSession(purpose: string, keys: ReadonlyMap<string, CryptoKey>): void {
  sessions.set(purpose, { keys: new Map(keys), closing: null });
  watch(true);
  restartIdle();
  notify();
}

/** The open keys by id, or null. The same map each time while the session stays open. */
export const sessionKeys = (purpose: string): ReadonlyMap<string, CryptoKey> | null => sessions.get(purpose)?.keys ?? null;

export function subscribeSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Run `callback` before the purpose's session closes, while its keys still work: the place to save edits. */
export function onBeforeClose(purpose: string, callback: () => unknown): () => void {
  const callbacks = beforeClose.get(purpose) ?? new Set();
  beforeClose.set(purpose, callbacks.add(callback));
  return () => void callbacks.delete(callback);
}

async function finish(purpose: string, session: Session) {
  const saves = [...(beforeClose.get(purpose) ?? [])].map(async (save) => {
    try {
      await save();
    } catch (error) {
      log.error("A save before closing failed:", error);
    }
  });
  let limit: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([Promise.all(saves), new Promise((resolve) => (limit = setTimeout(resolve, SAVE_WAIT_MS)))]);
  clearTimeout(limit);
  // Unlocked again meanwhile: that is a new session, and it stays.
  if (sessions.get(purpose) !== session) return;
  sessions.delete(purpose);
  if (sessions.size === 0) {
    clearTimeout(idleTimer);
    watch(false);
  }
  notify();
}

export async function closeSession(purpose: string): Promise<void> {
  const session = sessions.get(purpose);
  if (session) await (session.closing ??= finish(purpose, session));
}

/** Something was used: start the idle time again. Too late if it already ran out while timers were stopped. */
export function touchSession(): void {
  if (idleTooLong()) closeIfIdle();
  else restartIdle();
}

/** Whether a system picker that Dash opened is up, or was a moment ago. */
export function isPicking(): boolean {
  const now = Date.now();
  return now < pickedUntil || [...pickers].some(({ since }) => now - since < PICKING_MAX_MS);
}

/** Run something that opens a system picker, which hides Dash without the user leaving it. */
export async function whilePicking<T>(run: () => Promise<T>): Promise<T> {
  const picker = { since: Date.now() };
  pickers.add(picker);
  try {
    return await run();
  } finally {
    // Asked first: a picker that was up for too long doesn't get more time.
    const counted = isPicking();
    pickers.delete(picker);
    if (counted) {
      pickedUntil = Date.now() + AFTER_PICKING_MS;
      restartIdle();
    } else closeIfIdle();
  }
}

/** The app went out of sight: close everything now, unless a picker is what hid it. */
export async function leaveApp(): Promise<void> {
  if (!isPicking()) await closeAll();
}
