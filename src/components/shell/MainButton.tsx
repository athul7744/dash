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
  /** A lesser thing to add here, as a small part on the button's right: its icon alone. */
  side?: { label: string; icon: LucideIcon; onClick: () => void; disabled?: boolean };
}

const PART = "items-center outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60";
/** Half of a split button: the pill behind both has the color, so each only shades its own side. */
const HALF = "flex transition-[background-color] duration-200 hover:bg-black/10 active:bg-black/15";

/**
 * The one filled button a screen has. On a phone it floats above the app bar and
 * climbs out of the way of toasts; on a desktop it sits in the header, down to its
 * icon where the header is narrow. A `side` shares its pill, behind a thin line.
 */
export function MainButton({ action, placement }: { action: MainAction; placement: "phone" | "desktop" }) {
  const Icon = action.icon ?? Plus;
  const { side } = action;
  const phone = placement === "phone";
  const pill = {
    "data-slot": "main-button",
    "data-keyboard-away": phone ? "" : undefined,
    style: phone ? { bottom: "calc(var(--main-button-bottom) + var(--toast-lift, 0px))" } : undefined,
  };
  const pillClass = cn(
    "rounded-full bg-app font-heading font-bold text-on-app transition-[bottom,background-color,opacity,scale] duration-200",
    phone ? "fixed right-3 z-40 flex h-12 shadow-lg sm:hidden" : "hidden h-10 shrink-0 sm:flex",
  );

  const main = (
    <button
      type="button"
      {...(side ? null : pill)}
      onClick={action.onClick}
      disabled={action.disabled}
      title={phone ? undefined : action.label}
      className={cn(
        side ? cn(HALF, "rounded-l-full") : cn(pillClass, "active:scale-95 hover:bg-app/85"),
        PART,
        phone ? "gap-2 pl-4 text-base" : "gap-1.5 pl-3 text-[15px] sm:max-lg:w-10 sm:max-lg:justify-center sm:max-lg:p-0",
        phone ? (side ? "pr-3.5" : "pr-5") : side ? "pr-3" : "pr-4",
      )}
    >
      <Icon className={cn("transition-[rotate] duration-200", action.icon ? "in-active:-rotate-12" : "in-active:rotate-90", phone ? "size-5" : "size-[18px]")} strokeWidth={2.6} aria-hidden />
      <span className={phone ? undefined : "max-lg:sr-only"}>{action.label}</span>
    </button>
  );
  if (!side) return main;
  return (
    <div {...pill} className={cn(pillClass, "items-stretch")}>
      {main}
      <span aria-hidden className={cn("w-px shrink-0 self-center bg-on-app/35", phone ? "h-6" : "h-5")} />
      <button
        type="button"
        onClick={side.onClick}
        disabled={side.disabled}
        aria-label={side.label}
        title={side.label}
        className={cn(HALF, PART, "justify-center rounded-r-full", phone ? "w-[50px] pr-1" : "w-10 pr-0.5")}
      >
        <side.icon className={phone ? "size-[21px]" : "size-[18px]"} strokeWidth={2.3} aria-hidden />
      </button>
    </div>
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
