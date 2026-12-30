"use client";

import { cn } from "@/lib/shared/utils";
import { X, type LucideIcon } from "lucide-react";
import { WheelList } from "./WheelList";

/* ── Toggle pill button ─────────────────────────────────────────── */

interface ToggleButtonProps {
  active: boolean;
  onClick: () => void;
  icon: LucideIcon;
  label: string;
  /** Show the icon alone at every width; otherwise only a phone does. */
  iconOnly?: boolean;
}

/** Small to look at; the invisible border brings it up to a thumb's size. */
const WIDGET_BUTTON =
  "relative flex h-7 min-w-7 items-center justify-center gap-1.5 rounded-full text-xs font-medium outline-none transition-colors after:absolute after:-inset-2 focus-visible:ring-2 focus-visible:ring-ring";

export function ToggleButton({ active, onClick, icon: Icon, label, iconOnly }: ToggleButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={cn(
        WIDGET_BUTTON,
        !iconOnly && "sm:px-2.5",
        active ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {iconOnly ? null : <span className="max-sm:hidden">{label}</span>}
    </button>
  );
}

/* ── Dismiss (X) button ─────────────────────────────────────────── */

export function DismissButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Clear the picked day" className={cn(WIDGET_BUTTON, "bg-foreground text-background")}>
      <X className="size-3.5" aria-hidden />
    </button>
  );
}

/* ── Widget header ──────────────────────────────────────────────── */

interface WidgetHeaderProps {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  className?: string;
  children?: React.ReactNode;
}

export function WidgetHeader({ icon: Icon, title, subtitle, className, children }: WidgetHeaderProps) {
  return (
    <div className={cn("flex h-7 items-center justify-between gap-2 mb-3", className)}>
      <div className="flex min-w-0 items-center gap-2">
        <Icon className="size-[17px] shrink-0 text-muted-foreground" aria-hidden />
        <h3 className="font-heading text-[17px] leading-none font-bold text-foreground">{title}</h3>
        {subtitle && <span className="truncate font-serif text-[15px] leading-tight text-muted-foreground tabular-nums">{subtitle}</span>}
      </div>
      {children && (
        <div className="flex items-center gap-1.5">{children}</div>
      )}
    </div>
  );
}

/* ── The one big figure ─────────────────────────────────────────── */

export function WidgetFigure({ value, unit, detail }: { value: React.ReactNode; unit?: string; detail?: string }) {
  return (
    <div className="mb-3">
      <div className="flex items-baseline gap-1.5">
        <span className="truncate font-heading text-4xl leading-none font-bold text-foreground tabular-nums">{value}</span>
        {unit ? <span className="font-serif text-[15px] leading-none whitespace-nowrap text-muted-foreground">{unit}</span> : null}
      </div>
      {detail ? <div className="mt-1.5 truncate font-serif text-[15px] leading-tight text-muted-foreground">{detail}</div> : null}
    </div>
  );
}

/* ── Hatched empty state ────────────────────────────────────────── */

export function HatchedEmpty({ label, className }: { label?: string; className?: string }) {
  return (
    <div className={cn("hatch flex items-center justify-center rounded-xl text-center", className)}>
      {label ? <span className="rounded-full bg-card px-2.5 py-1 font-serif text-[15px] leading-tight text-muted-foreground">{label}</span> : null}
    </div>
  );
}

/* ── Wheel list overlay ─────────────────────────────────────────── */

/** Over a card's chart while it shows a list. A press anywhere on it closes it. */
export const OVERLAY = "absolute z-10 overflow-hidden animate-in fade-in-0 duration-200";

interface WheelOverlayProps {
  items: { name: string; hours: number; color: string; percentage: number }[];
  onClose: () => void;
}

export function WheelOverlay({ items, onClose }: WheelOverlayProps) {
  return (
    <div
      className={cn(OVERLAY, "inset-0 flex items-center justify-center rounded-[18px]")}
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-card/85" />
      <WheelList items={items} />
    </div>
  );
}

/* ── Activity list item (color dot + name + value) ──────────────── */

interface ActivityItemProps {
  name: string;
  color: string;
  value: string;
}

export function ActivityItem({ name, color, value }: ActivityItemProps) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="size-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
        <span className="truncate font-medium text-foreground">{name}</span>
      </div>
      <span className="shrink-0 text-muted-foreground tabular-nums">{value}</span>
    </div>
  );
}
