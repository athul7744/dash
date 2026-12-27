"use client";

import { createPortal } from "react-dom";
import { BarChart3, Flag } from "lucide-react";

import { PhoneFloat } from "@/components/shell/MainButton";
import { cn } from "@/lib/shared/utils";

const PILL =
  "relative inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-3.5 text-sm font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring";

interface YearPinsToggleProps {
  pinCount: number;
  pinsOpen: boolean;
  onToggle: () => void;
  /** Over the grid on a phone: solid, and as tall as the button beside it. */
  floating?: boolean;
}

/**
 * The flag that reveals the year's highlights, carrying the count. Its own
 * component because the activity view keeps it inside the insights panel while
 * the mood view keeps it beside the year filter.
 */
export function YearPinsToggle({ pinCount, pinsOpen, onToggle, floating = false }: YearPinsToggleProps) {
  return (
    <button
      type="button"
      data-app="year"
      onClick={onToggle}
      aria-pressed={pinsOpen}
      aria-label={pinsOpen ? "Hide highlights" : "Show highlights"}
      title={pinsOpen ? "Hide highlights" : "Show highlights"}
      className={cn(
        PILL,
        floating && "h-12 border border-border px-4 text-base shadow-lg",
        pinsOpen ? "bg-app-tint text-app" : cn(floating ? "bg-popover" : "bg-muted", "text-foreground/85 hover:bg-accent hover:text-foreground"),
        pinsOpen && floating && "border-app/50",
      )}
    >
      <Flag className="size-4" aria-hidden />
      {/* A "0" beside a flag reads as a broken counter; the bare flag already says
          the year has none. */}
      {pinCount > 0 ? <span className="tabular-nums">{pinCount}</span> : null}
    </button>
  );
}

interface YearViewControlsProps {
  /** How many highlights the year has — shown so the toggle says something. */
  pinCount: number;
  pinsOpen: boolean;
  onTogglePins: () => void;
  onOpenInsights: () => void;
  /** The view shows its insights in a side panel at `lg`, so the pair steps aside there. */
  hasSidePanel?: boolean;
  mounted?: boolean;
  active?: boolean;
}

/**
 * The two year-view extras: Insights, the view's main button, and beside it the
 * flag that pins the highlights. They sit in the filter row from `sm` up, and float
 * above the app bar on a phone, as every screen's main button does.
 *
 * Both year grids (activity and mood) render this, so the controls can't drift
 * apart between the two views.
 */
export function YearViewControls({
  pinCount,
  pinsOpen,
  onTogglePins,
  onOpenInsights,
  hasSidePanel = false,
  mounted = false,
  active = true,
}: YearViewControlsProps) {
  const insights = (className: string) => (
    <button
      type="button"
      data-app="tracker"
      onClick={onOpenInsights}
      className={cn(
        "flex shrink-0 items-center gap-2 rounded-full bg-app font-heading font-bold text-on-app outline-none transition-colors hover:bg-app/85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className,
      )}
    >
      <BarChart3 className="size-[18px]" strokeWidth={2.4} aria-hidden />
      Insights
    </button>
  );

  return (
    <>
      <div className={cn("hidden shrink-0 items-center gap-2 sm:flex", hasSidePanel && "lg:hidden")}>
        <YearPinsToggle pinCount={pinCount} pinsOpen={pinsOpen} onToggle={onTogglePins} />
        {insights("h-10 pr-4 pl-3 text-[15px]")}
      </div>

      {/* Portalled, so an animating ancestor's transform can't become the box it is
          fixed to. */}
      {mounted && active
        ? createPortal(
            <PhoneFloat>
              <div className="flex items-center gap-2">
                <YearPinsToggle pinCount={pinCount} pinsOpen={pinsOpen} onToggle={onTogglePins} floating />
                {insights("h-12 pr-5 pl-4 text-base shadow-lg")}
              </div>
            </PhoneFloat>,
            document.body,
          )
        : null}
    </>
  );
}
