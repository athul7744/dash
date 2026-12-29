"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Logs, MoreHorizontal, MoreVertical, Search, Settings } from "lucide-react";

import { LogViewerDialog } from "@/components/LogViewerDialog";
import { SharedPart } from "@/components/motion/ScreenTransition";
import { useCommandPalette } from "@/components/command/CommandPaletteProvider";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { dispatchOpenSettings } from "@/components/shell/open-settings";
import { APPS } from "@/lib/shared/apps";
import { graphApp, homeApp, tagsApp, trashApp, yearApp } from "@/lib/shared/destinations";
import { isLogViewerEnabled, subscribeToLogs } from "@/lib/shared/logger";
import { cn } from "@/lib/shared/utils";

/** Everywhere the app bar has no room for: reached from the More menu. */
const PLACES = [yearApp, graphApp, tagsApp, trashApp];

function DashMark({ word }: { word?: boolean }) {
  return (
    <span className="font-heading text-[21px] leading-none font-bold tracking-tight text-foreground" data-app="home">
      {word ? "Dash" : "D"}
      <span className="text-app">.</span>
    </span>
  );
}

/**
 * The six apps and Dash, with the current one named. One set of links in two
 * places: along the bottom of a phone, and inside the header on a desktop.
 */
export function AppLinks({ current, placement }: { current?: string; placement: "bar" | "header" }) {
  const bar = placement === "bar";
  const items = [
    { ...homeApp, Icon: null },
    ...APPS.map((app) => ({ ...app, Icon: app.icon })),
  ];

  return (
    <nav aria-label="Apps" className={cn("flex items-center", bar ? "w-full" : "gap-0.5")}>
      {items.map(({ id, name, href, Icon }) => {
        const active = id === current;
        const link = (
          <Link
            key={id}
            href={href}
            data-app={id}
            aria-label={name}
            aria-current={active ? "page" : undefined}
            title={bar ? undefined : name}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-full text-app outline-none transition-[color,background-color,scale] active:scale-92 focus-visible:ring-2 focus-visible:ring-ring",
              bar ? "h-[46px] min-w-0" : "h-[42px] min-w-[42px]",
              active ? "bg-app-tint" : "hover:bg-accent",
              // On a phone the named app takes the slack; with none named (Day,
              // Year, Trash…) the icons share the width evenly.
              bar && (active ? "flex-[1_0_auto] px-3" : current ? "flex-[0_1_41px]" : "flex-1"),
              !bar && active && (id === "home" ? "px-4" : "md:px-4"),
            )}
          >
            {Icon ? <Icon className="size-[21px] shrink-0" aria-hidden /> : <DashMark word={active} />}
            {active && Icon ? (
              <span className="font-heading text-base leading-none font-bold tracking-tight text-foreground max-sm:data-[long=true]:text-[15px] sm:max-md:hidden" data-long={name.length > 7}>
                {name}
                <span className="text-app">.</span>
              </span>
            ) : null}
          </Link>
        );
        // The named pill travels to the next app.
        return active ? <SharedPart key={id} name={`app-pill-${placement}`}>{link}</SharedPart> : link;
      })}
    </nav>
  );
}

/**
 * The phone's bottom bar. `tools` replaces the app links with a screen's own tools
 * (the note editor), keeping a way home beside them; that variant rides on top of
 * the on-screen keyboard, since its tools act on what is being typed.
 */
export function PhoneAppBar({ current, tools }: { current?: string; tools?: ReactNode }) {
  const router = useRouter();

  useEffect(() => {
    APPS.forEach((app) => router.prefetch(app.href));
    PLACES.forEach((place) => router.prefetch(place.href));
  }, [router]);

  const shell = "flex h-14 items-center rounded-full border border-foreground/14 bg-popover p-1 shadow-lg";

  return (
    <SharedPart name="app-bar">
      {/* Lets a list fade out behind the bar instead of being cut by it. */}
      <div
        aria-hidden
        data-keyboard-away=""
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-32 bg-gradient-to-t from-background from-35% to-transparent sm:hidden"
      />
      <div
        data-slot="app-bar"
        data-keyboard-away={tools ? undefined : ""}
        className="fixed inset-x-0 z-40 flex items-center gap-2 px-3 sm:hidden"
        style={{ bottom: tools ? "max(var(--app-bar-bottom), calc(var(--keyboard-inset, 0px) + 8px))" : "var(--app-bar-bottom)" }}
      >
        {tools ? (
          <>
            <Link href="/" aria-label="Dash" className={cn(shell, "size-14 shrink-0 justify-center")}>
              <DashMark />
            </Link>
            <div role="toolbar" aria-label="Page tools" className={cn(shell, "min-w-0 flex-1 justify-between")}>{tools}</div>
          </>
        ) : (
          <div className={cn(shell, "w-full")}>
            <AppLinks current={current} placement="bar" />
          </div>
        )}
      </div>
    </SharedPart>
  );
}

/**
 * The overflow menu: the screen's own actions first, then search, the places that
 * are not apps, and Settings.
 */
export function MoreMenu({ items, current, placement }: { items?: ReactNode; current?: string; placement: "phone" | "desktop" }) {
  const openSearch = useCommandPalette();
  const logsKept = useSyncExternalStore(subscribeToLogs, isLogViewerEnabled, () => false);
  const [logsOpen, setLogsOpen] = useState(false);
  const Dots = placement === "phone" ? MoreVertical : MoreHorizontal;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="More"
          className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:size-10"
        >
          <Dots className="size-5" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {items ? (
            <>
              {items}
              <DropdownMenuSeparator />
            </>
          ) : null}
          {placement === "phone" ? (
            <DropdownMenuItem onClick={openSearch}>
              <Search aria-hidden />
              Search
            </DropdownMenuItem>
          ) : null}
          {PLACES.map(({ id, href, name, icon: Icon }) => (
            <DropdownMenuItem
              key={id}
              render={<Link href={href} aria-current={id === current ? "page" : undefined} />}
              className={cn(id === current && "font-semibold")}
            >
              <Icon aria-hidden />
              {name}
            </DropdownMenuItem>
          ))}
          {/* The desktop header has a button of its own once it is wide enough. */}
          <DropdownMenuItem onClick={dispatchOpenSettings} className={cn(placement === "desktop" && "lg:hidden")}>
            <Settings aria-hidden />
            Settings
          </DropdownMenuItem>
          {logsKept ? (
            <DropdownMenuItem onClick={() => setLogsOpen(true)}>
              <Logs aria-hidden />
              Logs
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {logsOpen ? <LogViewerDialog open onOpenChange={setLogsOpen} /> : null}
    </>
  );
}
