"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Plus } from "lucide-react";

import { cn } from "@/lib/shared/utils";

/** A screen's one primary action. */
export interface MainAction {
  label: string;
  onClick: () => void;
  icon?: LucideIcon;
  disabled?: boolean;
}

/**
 * The one filled button a screen has. On a phone it floats above the app bar and
 * climbs out of the way of toasts; on a desktop it sits in the header, down to its
 * icon where the header is narrow.
 */
export function MainButton({ action, placement }: { action: MainAction; placement: "phone" | "desktop" }) {
  const Icon = action.icon ?? Plus;
  const phone = placement === "phone";

  return (
    <button
      type="button"
      data-slot="main-button"
      data-keyboard-away={phone ? "" : undefined}
      onClick={action.onClick}
      disabled={action.disabled}
      title={phone ? undefined : action.label}
      className={cn(
        "items-center rounded-full bg-app font-heading font-bold text-on-app outline-none transition-[bottom,background-color,opacity,scale] duration-200 active:scale-95 hover:bg-app/85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60",
        phone
          ? "fixed right-3 z-40 flex h-12 gap-2 pr-5 pl-4 text-base shadow-lg sm:hidden"
          : "hidden h-10 shrink-0 gap-1.5 pr-4 pl-3 text-[15px] sm:flex sm:max-lg:w-10 sm:max-lg:justify-center sm:max-lg:p-0",
      )}
      style={phone ? { bottom: "calc(var(--main-button-bottom) + var(--toast-lift, 0px))" } : undefined}
    >
      <Icon className={cn("transition-[rotate] duration-200", action.icon ? "in-active:-rotate-12" : "in-active:rotate-90", phone ? "size-5" : "size-[18px]")} strokeWidth={2.6} aria-hidden />
      <span className={phone ? undefined : "max-lg:sr-only"}>{action.label}</span>
    </button>
  );
}

/**
 * Holds a control of the screen's own (the week stepper, "Log now" with its menu)
 * at the main button's height, clear of toasts in the same way.
 */
export function PhoneFloat({ align = "right", children }: { align?: "right" | "center"; children: ReactNode }) {
  return (
    <div
      data-keyboard-away=""
      className={cn(
        "pointer-events-none fixed inset-x-3 z-40 flex transition-[bottom] duration-200 sm:hidden",
        align === "center" ? "justify-center" : "justify-end",
      )}
      style={{ bottom: "calc(var(--main-button-bottom) + var(--toast-lift, 0px))" }}
    >
      <div className="pointer-events-auto">{children}</div>
    </div>
  );
}
