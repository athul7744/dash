"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ListFilter, Search } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import type { GraphTagLegendEntry } from "@/hooks/use-note-graph";
import { cn } from "@/lib/shared/utils";

/** Whatever floats over the canvas. Above the fade behind the phone's app bar. */
export const GRAPH_FLOAT = "absolute z-40 border border-border bg-popover shadow-lg";

const DEPTHS = [1, 2, 3];

type LegendProps = {
  tags: GraphTagLegendEntry[];
  hiddenTagIds: Set<string>;
  onToggleTag: (id: string) => void;
};

type OptionProps = {
  hideClusters: boolean;
  onToggleClusters: () => void;
  showEntities: boolean;
  onToggleEntities: () => void;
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
  focused,
  onCollapse,
  tags,
  hiddenTagIds,
  onToggleTag,
  ...options
}: OptionProps & LegendProps & {
  searchQuery: string;
  onSearchChange: (value: string) => void;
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
          placeholder={focused ? "Search this cluster" : "Find a node"}
          aria-label={focused ? "Search this cluster" : "Find a node"}
          className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground sm:text-sm"
        />
      </label>

      {!focused || tags.length > 0 ? (
        <button
          type="button"
          onClick={() => setIsSheetOpen(true)}
          aria-label="Graph options"
          className="grid size-12 shrink-0 place-items-center rounded-full border border-input text-foreground/80 outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden"
        >
          <ListFilter className="size-[19px]" aria-hidden />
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
          <GraphLegend tags={tags} hiddenTagIds={hiddenTagIds} onToggleTag={onToggleTag} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function GraphOptions({ hideClusters, onToggleClusters, showEntities, onToggleEntities, depth, onDepthChange }: OptionProps) {
  const row = "flex min-h-12 items-center justify-between gap-2.5 text-base font-medium whitespace-nowrap sm:min-h-0 sm:text-sm";
  return (
    <>
      <label className={cn(row, "cursor-pointer")}>
        Hide clusters
        <Switch checked={hideClusters} onCheckedChange={onToggleClusters} />
      </label>
      <label className={cn(row, "cursor-pointer")}>
        <span>
          <span className="lg:hidden">Other apps</span>
          <span className="max-lg:hidden">Show other apps</span>
        </span>
        <Switch checked={showEntities} onCheckedChange={onToggleEntities} />
      </label>
      <div className={row}>
        <span aria-hidden>
          <span className="sm:max-lg:hidden">Neighbour </span>
          <span className="sm:max-lg:hidden">depth</span>
          <span className="hidden sm:max-lg:inline">Depth</span>
        </span>
        <div role="group" aria-label="Neighbour depth" className="flex rounded-full bg-secondary p-[3px]">
          {DEPTHS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === depth}
              onClick={() => onDepthChange(value)}
              className={cn(
                "h-9 w-11 rounded-full text-sm font-medium tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-7 sm:w-8",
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

/** The colours' key, which also filters: pressing a tag hides its notes. */
export function GraphLegend({ tags, hiddenTagIds, onToggleTag }: LegendProps) {
  if (tags.length === 0) return null;
  return (
    <section>
      <h2 className="mb-1 px-1.5 text-[13px] font-medium text-muted-foreground">Tags</h2>
      {tags.map((tag) => {
        const off = hiddenTagIds.has(tag.id);
        return (
          <button
            key={tag.id}
            type="button"
            aria-pressed={!off}
            onClick={() => onToggleTag(tag.id)}
            className={cn(
              "flex h-11 w-full items-center gap-2.5 rounded-xl px-1.5 text-[15px] font-medium outline-none transition-opacity hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring sm:h-8 sm:text-sm",
              off && "line-through opacity-50",
            )}
          >
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: tag.cssColor }} aria-hidden />
            <span className="min-w-0 flex-1 truncate text-left">{tag.name}</span>
            <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">{tag.count}</span>
          </button>
        );
      })}
    </section>
  );
}
