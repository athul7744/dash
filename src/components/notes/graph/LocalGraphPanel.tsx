"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { dispatchOpenEntity } from "@/components/links/EntityRefNode";
import { useNoteGraph, type GraphViewNode } from "@/hooks/use-note-graph";
import { neighborhood, type GraphLink } from "@/lib/notes/graph";
import { cn } from "@/lib/shared/utils";

import { NotesGraphCanvas } from "./NotesGraphCanvas";

/**
 * The part of the graph around the open note, at the note's foot. The full graph
 * canvas, given only what lies within `depth` links. Pressing a node opens it.
 * A note linked to nothing has no graph, so nothing shows.
 */
export function LocalGraphPanel({ pageId, onNavigateToPage }: { pageId: string; onNavigateToPage: (id: string) => void }) {
  const { nodes, links } = useNoteGraph();
  const [depth, setDepth] = useState(1);

  const near = useMemo(() => {
    const ids = new Set(neighborhood(pageId, links, depth).keys());
    return {
      nodes: nodes.filter((node) => ids.has(node.id)),
      links: links.filter((link) => ids.has(link.source) && ids.has(link.target)),
    };
  }, [pageId, nodes, links, depth]);

  if (near.nodes.length < 2) return null;

  return (
    <section aria-label="Linked nearby" className="overflow-hidden rounded-[18px] border border-border bg-card">
      <LocalGraphStage pageId={pageId} {...near} onNavigateToPage={onNavigateToPage} />
      <div className="flex min-h-11 items-center gap-2 border-t border-border pr-1.5 pl-3.5 text-[13px] text-muted-foreground">
        <span className="tabular-nums">{near.nodes.length - 1} nearby</span>
        <div role="group" aria-label="Links away" className="ml-auto flex items-center">
          <span aria-hidden className="mr-1">Links away</span>
          {[1, 2].map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setDepth(value)}
              aria-pressed={depth === value}
              className={cn(
                "grid size-11 place-items-center rounded-full font-medium tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring sm:size-8",
                depth === value ? "text-foreground sm:bg-accent" : "hover:text-foreground",
              )}
            >
              {value}
            </button>
          ))}
        </div>
        <Link href="/graph" className="flex h-11 items-center rounded-full px-2 font-semibold text-app outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring sm:h-8">
          Graph
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}

function LocalGraphStage({ pageId, nodes, links, onNavigateToPage }: { pageId: string; nodes: GraphViewNode[]; links: GraphLink[]; onNavigateToPage: (id: string) => void }) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = stageRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={stageRef} data-no-edge-swipe className="relative h-56">
      {size.width > 0 ? (
        <NotesGraphCanvas
          nodes={nodes}
          links={links}
          size={size}
          selectedId={pageId}
          onSelect={(id, kind) => (kind === "note" ? onNavigateToPage(id) : dispatchOpenEntity(kind, id))}
          depth={1}
          variant="mini"
        />
      ) : null}
    </div>
  );
}
