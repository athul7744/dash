"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, CircleAlert, RefreshCw, Trash2, X, type LucideIcon } from "lucide-react";

import { DURATION, EASE } from "@/lib/shared/motion";
import { cn } from "@/lib/shared/utils";

/**
 * What a toast reports, which picks its icon: something finished, something
 * removed, something that failed, or a new version to load.
 */
type ToastKind = "done" | "gone" | "failed" | "update";

export interface ToastOptions {
  message: string;
  /** Defaults to `gone` when the action is Undo, otherwise `done`. */
  kind?: ToastKind;
  /** Optional action button (e.g. "Undo"). */
  actionLabel?: string;
  onAction?: () => void;
  /** Auto-dismiss after this many ms. Defaults to 6000, or 3000 for a plain confirmation. */
  duration?: number;
}

interface ToastItem extends ToastOptions {
  id: number;
  kind: ToastKind;
}

interface ToastContextValue {
  toast: (opts: ToastOptions) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

/** Fire a transient toast (with an optional action). Throws if used outside the provider. */
export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within <ToastProvider>");
  return ctx;
}

const KIND_ICON: Record<ToastKind, { Icon: LucideIcon; className: string }> = {
  done: { Icon: Check, className: "icon-pop text-emerald-600 dark:text-emerald-400" },
  gone: { Icon: Trash2, className: "icon-toss text-muted-foreground" },
  failed: { Icon: CircleAlert, className: "icon-shake text-red-600 dark:text-red-300" },
  update: { Icon: RefreshCw, className: "text-app" },
};

/** More than this covers the screen; the oldest gives way to the newest. */
const MAX_TOASTS = 3;

const toastPresence = {
  initial: { opacity: 0, y: 12, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1, transition: { duration: DURATION.base, ease: EASE.standard } },
  exit: { opacity: 0, y: 8, scale: 0.98, transition: { duration: DURATION.fast, ease: EASE.exit } },
};

// Reduced motion: fade only, no slide/scale.
const toastPresenceReduced = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: DURATION.fast } },
  exit: { opacity: 0, transition: { duration: DURATION.fast } },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  // Above every layer that can raise one (dialog 50, alert dialog 60/61, the
  // editor's `[[` menu 80). A toast reports what just happened, so a modal it
  // was raised from must never hide it — an undo offered from inside a dialog is
  // worse than no undo, since the action still happened.

  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const stackRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const variants = reduce ? toastPresenceReduced : toastPresence;

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const toast = useCallback(
    (opts: ToastOptions) => {
      const id = nextId.current++;
      const kind = opts.kind ?? (opts.actionLabel === "Undo" ? "gone" : "done");
      setToasts((prev) => [...prev, { ...opts, kind, id }].slice(-MAX_TOASTS));
      const fallback = opts.actionLabel || kind === "failed" ? 6000 : 3000;
      timers.current.set(id, setTimeout(() => dismiss(id), opts.duration ?? fallback));
    },
    [dismiss],
  );

  // The phone's main button sits where toasts do, so it moves up by however tall
  // the stack is (`--toast-lift`, read by MainButton).
  const showing = toasts.length > 0;
  useEffect(() => {
    const root = document.documentElement;
    const stack = stackRef.current;
    if (!showing || !stack) {
      root.style.removeProperty("--toast-lift");
      return;
    }
    const update = () => root.style.setProperty("--toast-lift", `${stack.offsetHeight + 8}px`);
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(stack);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--toast-lift");
    };
  }, [showing]);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        ref={stackRef}
        className="pointer-events-none fixed inset-x-3 bottom-[max(calc(var(--app-bar-top)+8px),calc(var(--keyboard-inset,0px)+8px))] z-[90] flex flex-col items-center gap-2 sm:inset-x-6 sm:bottom-[calc(env(safe-area-inset-bottom,0px)+1.75rem)]"
        role="region"
        aria-label="Notifications"
        aria-live="polite"
      >
        <AnimatePresence initial={false}>
          {toasts.map((t) => {
            const { Icon, className } = KIND_ICON[t.kind];
            return (
              <motion.div
                key={t.id}
                layout={reduce ? false : "position"}
                variants={variants}
                initial="initial"
                animate="animate"
                exit="exit"
                data-kind={t.kind}
                className="pointer-events-auto flex min-h-14 w-full items-center gap-3 rounded-[18px] border border-foreground/18 bg-popover py-1.5 pr-1.5 pl-4 text-[15px] font-medium text-foreground shadow-[0_12px_30px_rgba(0,0,0,0.3)] sm:w-[420px] dark:bg-[#202027] dark:shadow-[0_12px_30px_rgba(0,0,0,0.5)]"
              >
                <Icon className={cn("size-[19px] shrink-0", className)} strokeWidth={2.4} aria-hidden />
                <span className="line-clamp-2 min-w-0 flex-1 leading-snug break-words">{t.message}</span>
                {t.actionLabel && (
                  <button
                    type="button"
                    onClick={() => {
                      t.onAction?.();
                      dismiss(t.id);
                    }}
                    className="h-11 shrink-0 rounded-full px-3 font-bold underline decoration-foreground/40 underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {t.actionLabel}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => dismiss(t.id)}
                  aria-label="Dismiss"
                  className="grid h-11 w-10 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-[17px]" aria-hidden />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}
