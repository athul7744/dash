"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { AppHeader } from "@/components/AppHeader";
import { EmptyState } from "@/components/shell/EmptyState";
import { Button } from "@/components/ui/button";
import { dispatchOpenEntity } from "@/components/links/EntityRefNode";
import { useNoteGraph, type GraphViewNode } from "@/hooks/use-note-graph";
import { REF_KIND_APP, REF_KIND_ICON, REF_KIND_LABEL, type RefKind } from "@/lib/links/tokens";
import { findNodes, type Size } from "@/lib/notes/graph";
import { graphApp } from "@/lib/shared/destinations";
import { cn } from "@/lib/shared/utils";
import { GraphCard } from "./GraphCard";
import { GraphControls, GraphKey, GRAPH_FLOAT, type GraphKeyEntry } from "./GraphControls";
import { NotesGraphCanvas } from "./NotesGraphCanvas";

const KINDS = Object.keys(REF_KIND_LABEL) as RefKind[];
const NO_TAG = "no-tag";
/** How many finds to list. More letters narrow them. */
const FINDS = 6;

/** The screen as it was left, so opening an item and coming back changes nothing. */
const left = new Map<string, unknown>();
function useKept<T>(name: string, first: T) {
  const [value, setValue] = useState<T>(() => (left.has(name) ? (left.get(name) as T) : first));
  useEffect(() => {
    left.set(name, value);
  }, [name, value]);
  return [value, setValue] as const;
}

/**
 * Every linked item across the apps, as one map. Tapping one lights it and what
 * it links to, and a card opens it. Items nothing links to gather in a disc per
 * app, which opens on a tap.
 */
export function NotesGraphView({ onOpenPage }: { onOpenPage: (id: string) => void }) {
  const { nodes, links, clusters, tags, noteClusterTags, isLoading } = useNoteGraph();

  const [searchQuery, setSearchQuery] = useState("");
  const [showLoose, setShowLoose] = useKept("loose", true);
  const [depth, setDepth] = useKept("depth", 1);
  const [hidden, setHidden] = useKept<ReadonlySet<string>>("hidden", new Set());
  const [openKind, setOpenKind] = useKept<RefKind | null>("open", null);
  const [selectedId, setSelectedId] = useKept<string | null>("selected", null);
  const [goTo, setGoTo] = useState<{ id: string } | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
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

  const visible = useMemo(() => {
    const shows = (node: GraphViewNode) => !hidden.has(node.kind) && !(node.kind === "note" && hidden.has(node.tagId ?? NO_TAG));
    const kept = nodes.filter(shows);
    const ids = new Set(kept.map((node) => node.id));
    return {
      nodes: kept,
      links: links.filter((link) => ids.has(link.source) && ids.has(link.target)),
      clusters: clusters.map((cluster) => {
        const nodes = cluster.nodes.filter(shows);
        return { ...cluster, nodes, count: nodes.length };
      }).filter((cluster) => cluster.count > 0),
    };
  }, [nodes, links, clusters, hidden]);

  // A cluster stays open only while it has items to show.
  const open = (showLoose && visible.clusters.find((cluster) => cluster.kind === openKind)) || null;
  const scene = open?.nodes ?? visible.nodes;
  const selected = scene.find((node) => node.id === selectedId) ?? null;

  // The search looks through the clusters too, unless one is open.
  const finds = useMemo(
    () => findNodes(open ? open.nodes : [...visible.nodes, ...(showLoose ? visible.clusters.flatMap((cluster) => cluster.nodes) : [])], searchQuery),
    [open, visible, showLoose, searchQuery],
  );
  const isSearching = searchQuery.trim() !== "";
  const matches = useMemo(() => (isSearching ? new Set(finds.map((node) => node.id)) : null), [isSearching, finds]);

  const { apps, noteTags } = useMemo(() => {
    const loose = clusters.flatMap((cluster) => cluster.nodes);
    const all = [...nodes, ...loose];
    const apps: GraphKeyEntry[] = KINDS
      .map((kind) => ({ id: kind, name: REF_KIND_LABEL[kind], app: REF_KIND_APP[kind], icon: REF_KIND_ICON[kind], count: all.filter((node) => node.kind === kind).length }))
      .filter((entry) => entry.count > 0);
    const byTag = new Map<string, GraphKeyEntry>();
    for (const { id, name, cssColor, count } of [...tags, ...noteClusterTags]) {
      byTag.set(id, { id, name, color: cssColor, count: count + (byTag.get(id)?.count ?? 0) });
    }
    const untagged = all.filter((node) => node.kind === "note" && !node.tagId).length;
    const noteTags = [...byTag.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    if (untagged > 0) noteTags.push({ id: NO_TAG, name: "No tag", color: "var(--color-muted-foreground)", count: untagged });
    return { apps, noteTags };
  }, [nodes, clusters, tags, noteClusterTags]);

  const show = (kind: RefKind | null) => {
    setSearchQuery("");
    setSelectedId(null);
    setOpenKind(kind);
  };
  const find = (node: GraphViewNode | undefined) => {
    if (!node) return;
    show(node.degree === 0 ? node.kind : null);
    setSelectedId(node.id);
    setGoTo({ id: node.id });
  };
  const openItem = (id: string, kind: RefKind) => (kind === "note" ? onOpenPage(id) : dispatchOpenEntity(kind, id));
  const toggle = (id: string) =>
    setHidden((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const key = { apps: open ? [] : apps, tags: !open || open.kind === "note" ? noteTags : [], hidden, onToggle: toggle };
  const hasKey = key.apps.length > 1 || key.tags.length > 1;
  const keyRight = hasKey && size.width >= 640 ? 232 : 0;
  // Room for the key and for the buttons along the bottom.
  const insets = useMemo(() => ({ right: keyRight, bottom: 60 }), [keyRight]);

  const isEmpty = !isLoading && nodes.length === 0 && clusters.length === 0;
  const isAllHidden = !isLoading && !isEmpty && scene.length === 0 && (!showLoose || visible.clusters.length === 0);
  const count = (n: number, one: string) => `${n.toLocaleString()} ${n === 1 ? one : `${one}s`}`;

  return (
    <div className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-background">
      <AppHeader app={graphApp} back={open ? () => show(null) : "/notes"}>
        <GraphControls
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onSearchEnter={() => find(finds[0])}
          showLoose={showLoose}
          onToggleLoose={() => {
            setShowLoose(!showLoose);
            show(null);
          }}
          depth={depth}
          onDepthChange={setDepth}
          focused={open != null}
          onCollapse={() => show(null)}
          {...key}
        />
      </AppHeader>

      <main className="relative min-h-0 flex-1 overflow-hidden">
        {/* On a phone the app bar floats over the canvas, so the graph is framed above it. */}
        <div
          ref={stageRef}
          // The phone's own Back leaves an open cluster first, as the arrow does.
          data-closes-on-back={open ? "" : undefined}
          onKeyDown={(event) => event.key === "Escape" && open && show(null)}
          className="absolute inset-0 max-sm:bottom-[var(--app-bar-top)]">
          {isEmpty ? (
            <EmptyState className="m-4 sm:mx-auto sm:mt-16 sm:max-w-xl">
              Nothing here yet. Type [[ in a note to link it to something, and both show up here.
            </EmptyState>
          ) : isAllHidden ? (
            <EmptyState
              className="m-4 sm:mx-auto sm:mt-16 sm:max-w-xl"
              action={<Button onClick={() => { setHidden(new Set()); setShowLoose(true); }}>Show everything</Button>}
            >
              Everything is hidden.
            </EmptyState>
          ) : size.width > 0 && !isLoading ? (
            <NotesGraphCanvas
              nodes={scene}
              links={open ? NO_LINKS : visible.links}
              clusters={open || !showLoose ? undefined : visible.clusters}
              open={open?.kind}
              onExpandCluster={show}
              onClear={() => {
                setSelectedId(null);
                setSearchQuery("");
              }}
              size={size}
              insets={insets}
              selectedId={selected?.id ?? null}
              // A second tap on the same item opens it.
              onSelect={(id, kind) => (id === selected?.id ? openItem(id, kind) : setSelectedId(id))}
              goTo={goTo}
              depth={depth}
              matches={matches}
            />
          ) : null}
        </div>

        {isSearching ? (
          <div className={cn(GRAPH_FLOAT, "inset-x-3 top-2 overflow-hidden rounded-[18px] p-1.5 sm:right-auto sm:left-6 sm:w-80")}>
            {finds.slice(0, FINDS).map((node) => {
              const Icon = REF_KIND_ICON[node.kind];
              return (
                <button
                  key={node.id}
                  type="button"
                  data-app={REF_KIND_APP[node.kind]}
                  onClick={() => find(node)}
                  className="flex h-11 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-[15px] font-medium outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:h-9 sm:text-sm"
                >
                  <Icon className="size-[18px] shrink-0 text-app sm:size-4" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{node.title}</span>
                </button>
              );
            })}
            {finds.length === 0 || finds.length > FINDS ? (
              <p className="flex h-9 items-center px-2.5 text-[13px] text-muted-foreground tabular-nums">
                {finds.length === 0 ? "Nothing found" : `${finds.length - FINDS} more`}
              </p>
            ) : null}
          </div>
        ) : null}

        {!isEmpty && !isAllHidden && !isLoading ? (
          <>
            {hasKey ? (
              <div className={cn(GRAPH_FLOAT, "top-4 right-6 max-h-[calc(100%-6rem)] w-52 overflow-y-auto rounded-[18px] p-3 max-sm:hidden")}>
                <GraphKey {...key} />
              </div>
            ) : null}
            {selected && !isSearching ? (
              <GraphCard node={selected} onOpen={() => openItem(selected.id, selected.kind)} onClose={() => setSelectedId(null)} />
            ) : null}
            <p className={cn(GRAPH_FLOAT, "pointer-events-none bottom-[calc(var(--app-bar-top)+10px)] left-3 flex h-11 items-center rounded-full px-4 text-[13px] whitespace-nowrap text-muted-foreground tabular-nums sm:bottom-4 sm:left-6")}>
              {open
                ? `${count(open.count, "item")}, not linked yet`
                : visible.links.length === 0
                  ? "No links yet. Type [[ to add one"
                  : `${count(visible.nodes.length, "item")}, ${count(visible.links.length, "link")}`}
            </p>
          </>
        ) : null}
      </main>
    </div>
  );
}

const NO_LINKS: never[] = [];
