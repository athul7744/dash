"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { AppHeader } from "@/components/AppHeader";
import { EmptyState } from "@/components/shell/EmptyState";
import { useNoteGraph } from "@/hooks/use-note-graph";
import { REF_KIND_LABEL, type RefKind } from "@/lib/links/tokens";
import { dispatchOpenEntity } from "@/components/links/EntityRefNode";
import { graphApp } from "@/lib/shared/destinations";
import { NotesGraphCanvas } from "./NotesGraphCanvas";
import { GraphControls, GraphLegend, GRAPH_FLOAT } from "./GraphControls";

/** The faint dots under the graph, which show the canvas moving. */
const GRID = {
  backgroundImage: "radial-gradient(circle at 1px 1px, color-mix(in oklab, var(--foreground) 9%, transparent) 1px, transparent 0)",
  backgroundSize: "26px 26px",
};

/**
 * Full-surface, force-directed graph of the whole vault. Connected items are
 * nodes, resolved `[[links]]` are edges; clicking a node opens it. Every kind's
 * unlinked items collapse into a single cluster puck, expanded on click.
 * Reactive — it live-updates as items and links change.
 */
export function NotesGraphView({ onOpenPage }: { onOpenPage: (id: string) => void }) {
  const { nodes, links, clusters, tags, noteClusterTags, isLoading } = useNoteGraph();

  const [searchQuery, setSearchQuery] = useState("");
  const [hideClusters, setHideClusters] = useState(false);
  const [showEntities, setShowEntities] = useState(true);
  const [depth, setDepth] = useState(1);
  const [hiddenTagIds, setHiddenTagIds] = useState<Set<string>>(new Set());
  const [focusKind, setFocusKind] = useState<RefKind | null>(null);

  // Measure the stage so the SVG and centering forces get real dimensions.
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

  // Apply the tag + show-apps filters to the core, then keep only links between
  // the surviving nodes so the simulation never references a hidden node.
  const { visibleNodes, visibleLinks } = useMemo(() => {
    const kept = nodes.filter((node) => {
      if (!showEntities && node.kind !== "note") return false;
      if (node.kind === "note" && node.tagId && hiddenTagIds.has(node.tagId)) return false;
      if (node.kind === "note" && !node.tagId && hiddenTagIds.has("__untagged__")) return false;
      return true;
    });
    const keptIds = new Set(kept.map((n) => n.id));
    const visibleLinks = links.filter((link) => keptIds.has(link.source) && keptIds.has(link.target));
    return { visibleNodes: kept, visibleLinks };
  }, [nodes, links, showEntities, hiddenTagIds]);

  // Cluster pucks respect the same show-apps toggle; "Hide clusters" drops them.
  // The note cluster also honours the tag filter, so the legend works when
  // drilled into it (and the puck's dot count tracks the hidden tags).
  const visibleClusters = useMemo(() => {
    if (hideClusters) return [];
    return clusters
      .filter((c) => showEntities || c.kind === "note")
      .map((c) => {
        if (c.kind !== "note") return c;
        const nodes = c.nodes.filter((n) => !(n.tagId && hiddenTagIds.has(n.tagId)));
        return { ...c, nodes, count: nodes.length };
      })
      .filter((c) => c.count > 0);
  }, [clusters, hideClusters, showEntities, hiddenTagIds]);

  // Only honour a focus whose cluster is still visible (item may have just been
  // linked away, or its kind toggled off) — derived so no effect chases state.
  const activeFocus = focusKind && visibleClusters.some((c) => c.kind === focusKind) ? focusKind : null;
  const focusCount = activeFocus ? (visibleClusters.find((c) => c.kind === activeFocus)?.count ?? 0) : 0;
  const focusSummary = activeFocus ? `${focusCount} ${REF_KIND_LABEL[activeFocus].toLowerCase()}, not linked yet` : undefined;
  // Legend stays visible while drilled in, scoped to that cluster's tags (only
  // the note cluster carries tags; other kinds show an empty — hidden — legend).
  const legendTags = activeFocus === "note" ? noteClusterTags : activeFocus ? [] : tags;

  // Search is scoped to the current view, so reset it whenever focus changes.
  const expandCluster = (kind: RefKind) => {
    setSearchQuery("");
    setFocusKind(kind);
  };
  const collapse = () => {
    setSearchQuery("");
    setFocusKind(null);
  };

  // Toggling either control ends an open focus (a hidden cluster can't stay open).
  const toggleClusters = () => {
    setHideClusters((value) => !value);
    collapse();
  };
  const toggleEntities = () => {
    setShowEntities((value) => !value);
    collapse();
  };

  const toggleTag = (id: string) =>
    setHiddenTagIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const isEmpty = !isLoading && nodes.length === 0 && clusters.length === 0;

  return (
    <div className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-background">
      <AppHeader app={graphApp} back="/notes">
        <GraphControls
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          hideClusters={hideClusters}
          onToggleClusters={toggleClusters}
          showEntities={showEntities}
          onToggleEntities={toggleEntities}
          depth={depth}
          onDepthChange={setDepth}
          focused={activeFocus != null}
          onCollapse={collapse}
          tags={legendTags}
          hiddenTagIds={hiddenTagIds}
          onToggleTag={toggleTag}
        />
      </AppHeader>

      <main className="relative min-h-0 flex-1 overflow-hidden" style={GRID}>
        {/* On a phone the app bar floats over the canvas, so the graph is framed above it. */}
        <div ref={stageRef} className="absolute inset-0 max-sm:bottom-[var(--app-bar-top)]">
          {isEmpty ? (
            <EmptyState className="m-4 sm:mx-auto sm:mt-16 sm:max-w-xl">
              Nothing to map yet. Link a note to something with [[ and it shows up here.
            </EmptyState>
          ) : size.width > 0 ? (
            <NotesGraphCanvas
              nodes={visibleNodes}
              links={visibleLinks}
              clusters={visibleClusters}
              focusKind={activeFocus}
              onExpandCluster={expandCluster}
              onCollapse={collapse}
              size={size}
              selectedId={null}
              onSelect={(id, kind) => (kind === "note" ? onOpenPage(id) : dispatchOpenEntity(kind, id))}
              depth={depth}
              searchQuery={searchQuery}
            />
          ) : null}
        </div>

        {!isEmpty ? (
          <>
            {legendTags.length > 0 ? (
              <div className={`${GRAPH_FLOAT} top-4 right-6 max-h-[calc(100%-6rem)] w-52 overflow-y-auto rounded-[18px] p-3 max-sm:hidden`}>
                <GraphLegend tags={legendTags} hiddenTagIds={hiddenTagIds} onToggleTag={toggleTag} />
              </div>
            ) : null}
            <p className={`${GRAPH_FLOAT} pointer-events-none bottom-[calc(var(--app-bar-top)+10px)] left-3 flex h-11 items-center rounded-full px-4 text-[13px] whitespace-nowrap text-muted-foreground tabular-nums sm:bottom-4 sm:left-6`}>
              {focusSummary ?? `${visibleNodes.length} nodes, ${visibleLinks.length} links, ${visibleClusters.length} clusters`}
            </p>
          </>
        ) : null}
      </main>
    </div>
  );
}
