"use client";

import { useRef, type ReactNode } from "react";
import { ChevronDown, Plus, Settings } from "lucide-react";

import { AppHeader } from "@/components/AppHeader";
import { SyncIndicator } from "@/components/SyncIndicator";
import { useCapture } from "@/components/capture/CaptureProvider";
import { MoreMenu } from "@/components/shell/AppBar";
import { Drift } from "@/components/shell/Drift";
import { dispatchOpenSettings } from "@/components/shell/open-settings";
import { Button } from "@/components/ui/button";
import { homeApp } from "@/lib/shared/destinations";

/**
 * Dash's layout, shared with its loading skeleton. Everything scrolls as one. The
 * hero fills the first screen, so no section shows until the page is scrolled; an
 * arrow at its foot says there is more. On a phone the extra 28px is the overlap
 * the first panel slides up by.
 */
export function DashFrame({ hero, children }: { hero: ReactNode; children: ReactNode }) {
  const openCapture = useCapture();
  const sections = useRef<HTMLDivElement>(null);

  return (
    <div data-app="home" className="absolute inset-0 flex flex-col overflow-hidden bg-background">
      <Drift colors={["#4a64b5", "#2b8372", "#b23a48"]} strength={0.32} className="mx-auto max-w-[760px] overflow-visible" />
      <AppHeader
        app={homeApp}
        phoneTitle="none"
        actions={
          <Button variant="ghost" size="lg" onClick={openCapture} title="Capture (⌘/Ctrl+I)">
            <Plus className="text-app" aria-hidden />
            Capture
          </Button>
        }
      />
      <div data-scroll-container className="relative min-h-0 flex-1 overflow-y-auto">
        <div className="flex min-h-[calc(100%+28px)] flex-col px-4 pb-[calc(var(--main-button-bottom)+28px)] sm:min-h-full sm:px-6 sm:pt-4 sm:pb-3">
          <div className="-mr-2.5 flex items-center pt-[calc(env(safe-area-inset-top,0px)+4px)] pb-1 pl-1 sm:hidden">
            <span className="font-heading text-[26px] leading-none font-bold tracking-tight text-foreground">
              Dash<span className="text-app">.</span>
            </span>
            <span className="ml-3 flex min-w-0 flex-1">
              <SyncIndicator />
            </span>
            <Button variant="ghost" size="icon" onClick={openCapture} aria-label="Capture">
              <Plus className="size-6 text-app" strokeWidth={2.4} aria-hidden />
            </Button>
            <Button variant="ghost" size="icon" onClick={dispatchOpenSettings} aria-label="Settings" className="text-muted-foreground">
              <Settings className="size-[21px]" aria-hidden />
            </Button>
            <MoreMenu current={homeApp.id} placement="phone" />
          </div>
          <div className="my-auto py-2">{hero}</div>
          <button
            type="button"
            aria-label="Show today's cards"
            onClick={() => sections.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}
            className="mx-auto grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronDown className="size-5" aria-hidden />
          </button>
        </div>
        {/* Wider, the ground closes over the drift so it never shows between cards. */}
        <div
          ref={sections}
          className="scroll-mt-[calc(env(safe-area-inset-top,0px)+28px)] sm:scroll-mt-0 sm:bg-linear-to-b sm:from-transparent sm:to-background sm:to-[120px] sm:pt-4"
        >
          <div className="flex flex-col sm:mx-auto sm:max-w-[760px] sm:gap-4 sm:px-6 sm:pb-10">{children}</div>
        </div>
      </div>
    </div>
  );
}
