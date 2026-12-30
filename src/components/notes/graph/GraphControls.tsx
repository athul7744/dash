"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ListFilter, Search, type LucideIcon } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/shared/utils";

/** Whatever floats over the canvas. Above the fade behind the phone's app bar. */
export const GRAPH_FLOAT = "absolute z-40 border border-border bg-popover shadow-lg";

const DEPTHS = [1, 2, 3];

/** A line of the key: what a color means, how many items wear it, and whether they show. */
export type GraphKeyEntry = { id: string; name: string; count: number; app?: string; icon?: LucideIcon; color?: string };

type KeyProps = {
  apps: GraphKeyEntry[];
  tags: GraphKeyEntry[];
  /** The ids of what is left out. */
  hidden: ReadonlySet<string>;
  onToggle: (id: string) => void;
};

type OptionProps = {
  showLoose: boolean;
  onToggleLoose: () => void;
  depth: number;
  onDepthChange: (value: number) => void;
};

/**
 * The row under the title: find a node, and what the graph shows. A phone keeps
 * the options in a sheet. Inside an open cluster only the search means anything,
 * so it stands beside the way back.
 */
export function GraphControls({
  searchQuery,
  onSearchChange,
  onSearchEnter,
  focused,
  onCollapse,
  apps,
  tags,
  hidden,
  onToggle,
  ...options
}: OptionProps & KeyProps & {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onSearchEnter: () => void;
  /** Whether a cluster is open. */
  focused: boolean;
  onCollapse: () => void;
}) {
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const back = "flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:h-10";

  return (
    <div className="flex items-center gap-2 sm:gap-4">
      {focused ? (
        <button type="button" onClick={onCollapse} className={cn(back, "-ml-2")}>
          <ArrowLeft className="size-[18px]" aria-hidden />
          <span>Back<span className="max-sm:sr-only"> to graph</span></span>
        </button>
      ) : (
        <Link href="/notes" className={cn(back, "-ml-3 max-sm:hidden")}>
          <ArrowLeft className="size-[18px]" aria-hidden />
          Notes
        </Link>
      )}

      <label className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-full border border-input bg-field px-[18px] text-muted-foreground transition-colors focus-within:border-ring sm:h-10 sm:max-w-72 sm:px-4">
        <Search className="size-[18px] shrink-0 sm:size-4" aria-hidden />
        <input
          type="search"
          value={searchQuery}
          onChange={(event) => onSearchChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.currentTarget.blur();
            onSearchEnter();
          }}
          enterKeyHint="search"
          placeholder={focused ? "Find one of these" : "Find an item"}
          aria-label={focused ? "Find one of these" : "Find an item"}
          className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground sm:text-sm"
        />
      </label>

      {!focused || tags.length > 1 ? (
        <button
          type="button"
          onClick={() => setIsSheetOpen(true)}
          aria-label={hidden.size > 0 ? "Graph options, some items are hidden" : "Graph options"}
          className="relative grid size-12 shrink-0 place-items-center rounded-full border border-input text-foreground/80 outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden"
        >
          <ListFilter className="size-[19px]" aria-hidden />
          {hidden.size > 0 ? <span className="absolute top-0.5 right-0.5 size-2.5 rounded-full bg-app" aria-hidden /> : null}
        </button>
      ) : null}
      {!focused ? (
        <div className="ml-auto flex items-center gap-5 max-sm:hidden">
          <GraphOptions {...options} />
        </div>
      ) : null}

      <Dialog open={isSheetOpen} onOpenChange={setIsSheetOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogTitle>Graph options</DialogTitle>
          <DialogDescription className="sr-only">Choose what the graph shows.</DialogDescription>
          {!focused ? (
            <div className="flex flex-col">
              <GraphOptions {...options} />
            </div>
          ) : null}
          <GraphKey apps={apps} tags={tags} hidden={hidden} onToggle={onToggle} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function GraphOptions({ showLoose, onToggleLoose, depth, onDepthChange }: OptionProps) {
  const row = "flex min-h-12 items-center justify-between gap-2.5 text-base font-medium whitespace-nowrap sm:min-h-0 sm:text-sm";
  return (
    <>
      <label className={cn(row, "cursor-pointer")}>
        Items with no links
        <Switch checked={showLoose} onCheckedChange={onToggleLoose} />
      </label>
      <div className={row}>
        <span aria-hidden>Links away</span>
        <div role="group" aria-label="Links away" className="flex rounded-full bg-secondary p-[3px]">
          {DEPTHS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === depth}
              onClick={() => onDepthChange(value)}
              className={cn(
                "relative h-9 w-11 rounded-full text-sm font-medium tabular-nums outline-none after:absolute after:inset-x-0 after:-inset-y-1 focus-visible:ring-2 focus-visible:ring-ring sm:h-7 sm:w-8",
                value === depth ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {value}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

/** What the icons and colors mean. Pressing a line hides its items. */
export function GraphKey({ apps, tags, hidden, onToggle }: KeyProps) {
  return (
    <div className="flex flex-col gap-3">
      {[{ title: "Apps", entries: apps }, { title: "Notes by tag", entries: tags }].map(({ title, entries }) =>
        entries.length > 1 ? (
          <section key={title}>
            <h2 className="mb-1 px-1.5 text-[13px] font-medium text-muted-foreground">{title}</h2>
            {entries.map(({ id, name, count, app, icon: Icon, color }) => {
              const off = hidden.has(id);
              return (
                <button
                  key={id}
                  type="button"
                  data-app={app}
                  aria-pressed={!off}
                  onClick={() => onToggle(id)}
                  className={cn(
                    "flex h-11 w-full items-center gap-2.5 rounded-xl px-1.5 text-[15px] font-medium outline-none transition-opacity hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring sm:h-8 sm:text-sm",
                    off && "line-through opacity-50",
                  )}
                >
                  <span className="grid w-[18px] shrink-0 place-items-center" aria-hidden>
                    {Icon ? <Icon className="size-[18px] text-app sm:size-4" /> : <span className="size-2.5 rounded-full" style={{ backgroundColor: color }} />}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-left">{name}</span>
                  <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">{count}</span>
                </button>
              );
            })}
          </section>
        ) : null,
      )}
    </div>
  );
}
