"use client";

import { type ReactNode, useEffect, useInsertionEffect, useState } from "react";
import { ArrowLeft, Search, Settings } from "lucide-react";

import { SyncIndicator } from "@/components/SyncIndicator";
import { SearchIndexProgressBar } from "@/components/SearchIndexProgressBar";
import { SettingsDialog } from "@/components/SettingsDialog";
import { useCommandPalette } from "@/components/command/CommandPaletteProvider";
import { ImportLogseqDialog } from "@/components/notes/page/ImportLogseqDialog";
import { SharedPart } from "@/components/motion/ScreenTransition";
import { AppLinks, MoreMenu, PhoneAppBar } from "@/components/shell/AppBar";
import { EntityTile } from "@/components/shell/EntityTile";
import { MainButton, type MainAction } from "@/components/shell/MainButton";
import { OPEN_SETTINGS_EVENT, dispatchOpenSettings } from "@/components/shell/open-settings";
import { useBack } from "@/hooks/use-back";
import { useMounted } from "@/hooks/use-mounted";
import { APPS, type AppConfig } from "@/lib/shared/apps";
import { cn } from "@/lib/shared/utils";

interface AppHeaderProps {
  /** The app or destination this screen belongs to: its name, icon and accent. */
  app: AppConfig;
  /** Secondary actions, shown in the desktop header. */
  actions?: ReactNode;
  /** The same actions as menu items, shown first in the phone's More menu. */
  mobileMenuItems?: ReactNode;
  /** The screen's one filled button: floating on a phone, in the header on a desktop. */
  mainAction?: MainAction;
  /**
   * Shows the phone's back arrow. Set it on every screen that has no place in the app bar. It
   * goes back to the screen before, or to this address when there is none; or it runs this.
   */
  back?: string | (() => void);
  /** Content under the title row, such as a filter bar. */
  children?: ReactNode;
  /**
   * `bar` draws the phone's title row here. `none` leaves it to the screen: a
   * `HeroPanel` carries the title inside its own colour, and an open note has its
   * own top bar.
   */
  phoneTitle?: "bar" | "none";
  /** Replaces the phone's app links with this screen's tools. */
  phoneTools?: ReactNode;
}

function PhoneBack({ back }: { back: string | (() => void) }) {
  const goBack = useBack(typeof back === "string" ? back : "/");
  return (
    <button
      type="button"
      onClick={typeof back === "string" ? goBack : back}
      aria-label="Back"
      className="-ml-2.5 grid size-11 place-items-center rounded-full text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeft className="size-[22px]" aria-hidden />
    </button>
  );
}

/**
 * The phone's title row. An app's front page has the connection, its name in the middle and the
 * More menu. Any other screen has a back arrow with the name right beside it.
 */
export function PhoneTitleRow({
  app,
  back,
  action,
  menuItems,
  className,
}: {
  app: AppConfig;
  back?: AppHeaderProps["back"];
  /** A button beside the More menu. */
  action?: ReactNode;
  menuItems?: ReactNode;
  className?: string;
}) {
  return (
    <div data-app={app.id} className={cn("grid h-13 items-center gap-1 sm:hidden", back ? "grid-cols-[auto_minmax(0,1fr)_auto]" : "grid-cols-[minmax(max-content,1fr)_auto_minmax(44px,1fr)]", className)}>
      <div className="flex items-center">{back ? <PhoneBack back={back} /> : <SyncIndicator compact />}</div>
      <div className={cn("flex min-w-0 items-center gap-2.5", !back && "justify-center")}>
        <EntityTile app={app.id} icon={app.icon} />
        <h1 className="truncate font-heading text-[25px] leading-none font-bold tracking-tight text-foreground">
          {app.name}
          <span className="text-app">.</span>
        </h1>
      </div>
      <div className="-mr-2.5 flex justify-end">
        {action}
        <MoreMenu items={menuItems} current={app.id} placement="phone" />
      </div>
    </div>
  );
}

/** ⌘K on a Mac, Ctrl K elsewhere. Unknown until the browser says, so blank on the server. */
export function SearchHint() {
  const mounted = useMounted();
  const mac = mounted && /Mac|iPhone|iPad/.test(navigator.platform);
  return (
    <kbd className="ml-auto rounded-full bg-accent px-2 py-0.5 font-sans text-xs font-medium text-muted-foreground">
      {mounted ? (mac ? "⌘K" : "Ctrl K") : " "}
    </kbd>
  );
}

/**
 * The frame around every screen. On a desktop: one header with the apps, search,
 * the screen's actions and its main button. On a phone: a title row on top, and
 * the app bar and main button at the bottom.
 *
 * The desktop header has to hold from 640px up, so as it narrows it gives up words
 * before buttons: the search field when what is left can't hold it, the actions'
 * labels below `xl`, the main
 * button's label, the sync word and Settings (it is in More) below `lg`, the current
 * app's name below `md`.
 */
export function AppHeader({
  app,
  actions,
  mobileMenuItems,
  mainAction,
  back,
  children,
  phoneTitle = "bar",
  phoneTools,
}: AppHeaderProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const openSearch = useCommandPalette();

  // Every surface portalled to <body> (dialogs, sheets, menus) wears the app's accent. Set
  // before the new screen is styled: set after, its icons fade in from the last app's color.
  useInsertionEffect(() => {
    document.body.dataset.app = app.id;
  }, [app.id]);

  useEffect(() => {
    const open = () => setSettingsOpen(true);
    window.addEventListener(OPEN_SETTINGS_EVENT, open);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, open);
  }, []);

  // Dash and the six apps are in the bar; a destination (Day, Trash…) is not, so
  // the desktop header names it beside the links instead.
  const inBar = app.id === "home" || APPS.some((a) => a.id === app.id);
  const PlaceIcon = app.icon;
  const isHome = app.id === "home";

  return (
    <>
      <SharedPart name="app-header">
      <header
        data-app={app.id}
        className={cn(
          "sticky top-0 z-20 shrink-0 bg-background [touch-action:pan-y]",
          // Dash's drift runs on behind the header.
          isHome ? "sm:bg-transparent" : "sm:border-b sm:border-border",
          phoneTitle === "bar" && "border-b border-border",
        )}
      >
        {phoneTitle === "bar" ? (
          <PhoneTitleRow app={app} back={back} menuItems={mobileMenuItems} className="px-4 pt-[env(safe-area-inset-top,0px)] box-content" />
        ) : null}

        <div className="hidden h-16 items-center gap-2 px-4 sm:flex lg:gap-3 lg:px-6">
          <div className="-ml-2.5 flex items-center gap-2">
            <AppLinks current={inBar ? app.id : undefined} placement="header" />
            {!inBar ? (
              <span className="flex h-[42px] items-center min-w-[42px] justify-center gap-2 rounded-full bg-app-tint text-app md:px-4">
                <PlaceIcon className="size-[18px]" aria-hidden />
                <span className="font-heading text-[17px] leading-none font-bold tracking-tight text-foreground max-md:sr-only">
                  {app.name}
                  <span className="text-app">.</span>
                </span>
              </span>
            ) : null}
            <SyncIndicator compact />
          </div>
          {/* Takes the room the rest leaves: the whole field when it fits there, else
              its icon. Dash has its own search field in the middle of the page. */}
          <div className="@container flex min-w-10 flex-1 justify-end">
            {!isHome ? (
              <button
                type="button"
                onClick={openSearch}
                aria-label="Search everything"
                title="Search everything"
                className="flex h-10 w-10 shrink-0 items-center justify-center gap-2.5 rounded-full text-sm text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring @min-[15rem]:w-60 @min-[15rem]:justify-start @min-[15rem]:border @min-[15rem]:border-input @min-[15rem]:bg-field @min-[15rem]:pr-2 @min-[15rem]:pl-4"
              >
                <Search className="size-5 shrink-0 @min-[15rem]:size-4" aria-hidden />
                <span className="hidden whitespace-nowrap @min-[15rem]:inline">Search everything</span>
                <span className="ml-auto hidden @min-[15rem]:inline-flex"><SearchHint /></span>
              </button>
            ) : null}
          </div>
          {actions}
          {mainAction ? <MainButton action={mainAction} placement="desktop" /> : null}
          <div className="flex">
            <button
              type="button"
              onClick={dispatchOpenSettings}
              aria-label="Settings"
              title="Settings"
              className="grid size-10 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-lg:hidden"
            >
              <Settings className="size-5" aria-hidden />
            </button>
            <MoreMenu current={app.id} placement="desktop" />
          </div>
        </div>

        {children ? <div className="px-4 pb-3 sm:px-6 sm:py-3">{children}</div> : null}

        {/* One-time search-index build indicator (renders nothing when idle). */}
        <SearchIndexProgressBar />
      </header>
      </SharedPart>

      {mainAction ? (
        <SharedPart name="main-button">
          <MainButton action={mainAction} placement="phone" />
        </SharedPart>
      ) : null}
      <PhoneAppBar current={inBar ? app.id : undefined} tools={phoneTools} />

      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        onImportLogseq={() => setImportOpen(true)}
      />
      {/* Mounted only while open: it queries every page, definition and tag, and
          this header is on every route. */}
      {importOpen ? <ImportLogseqDialog open onOpenChange={setImportOpen} /> : null}
    </>
  );
}
