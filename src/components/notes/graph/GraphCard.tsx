"use client";

import { X } from "lucide-react";

import { EntityTile } from "@/components/shell/EntityTile";
import { Button } from "@/components/ui/button";
import type { GraphViewNode } from "@/hooks/use-note-graph";
import { REF_KIND_APP, REF_KIND_ICON } from "@/lib/links/tokens";
import { cn } from "@/lib/shared/utils";
import { GRAPH_FLOAT } from "./GraphControls";

/** The chosen item: its whole name, how many links it has, and the way into it. */
export function GraphCard({ node, onOpen, onClose }: { node: GraphViewNode; onOpen: () => void; onClose: () => void }) {
  return (
    <section
      aria-label="Chosen item"
      aria-live="polite"
      className={cn(GRAPH_FLOAT, "inset-x-3 bottom-[calc(var(--app-bar-top)+64px)] flex items-center gap-3 rounded-[18px] py-2.5 pr-1 pl-3 sm:right-auto sm:bottom-[70px] sm:left-6 sm:w-[22rem]")}
    >
      <EntityTile app={REF_KIND_APP[node.kind]} icon={REF_KIND_ICON[node.kind]} size={38} />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-3 text-[15px] leading-snug font-semibold break-words">{node.title}</p>
        <p className="text-[13px] text-muted-foreground tabular-nums">
          {node.degree === 0 ? "Not linked yet" : node.degree === 1 ? "1 link" : `${node.degree} links`}
        </p>
      </div>
      <Button onClick={onOpen}>Open</Button>
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="-ml-2 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-[18px]" aria-hidden />
      </button>
    </section>
  );
}
