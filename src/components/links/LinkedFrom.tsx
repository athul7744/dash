"use client";

/**
 * Compact "N linked" affordance for entity cards. Renders nothing when there
 * are no backlinks; otherwise a quiet link that opens a popover with the local
 * connections graph (centered on this entity) and, beneath it, the list of
 * items that reference it. Keeps cards light — nothing is shown inline.
 */

import { useEffect, useState } from "react";
import { CornerUpLeft } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { LocalGraphPanel } from "@/components/notes/graph/LocalGraphPanel";
import { OPEN_ENTITY_EVENT, dispatchOpenEntity } from "@/components/links/EntityRefNode";
import { EntityList, EntityRow } from "@/components/links/EntityRow";
import { SectionLabel } from "@/components/shell/SectionLabel";
import { useBacklinks } from "@/hooks/use-links";
import { cn } from "@/lib/shared/utils";

export function LinkedFrom({ targetId, className }: { targetId?: string | null; className?: string }) {
  const backlinks = useBacklinks(targetId);
  const [open, setOpen] = useState(false);

  // Close the popover whenever a target opens (from the graph or the list).
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener(OPEN_ENTITY_EVENT, close);
    return () => window.removeEventListener(OPEN_ENTITY_EVENT, close);
  }, [open]);

  if (!targetId || backlinks.length === 0) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(
          "relative inline-flex items-center gap-1 rounded-md text-xs font-medium text-muted-foreground underline decoration-dotted decoration-muted-foreground/40 underline-offset-2 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring after:absolute after:-inset-x-1 after:-inset-y-3.5 sm:after:hidden",
          className,
        )}
      >
        <CornerUpLeft className="h-3 w-3" aria-hidden />
        {backlinks.length} linked
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-[min(80dvh,36rem)] w-80 max-w-[calc(100vw-1.5rem)] gap-0 overflow-y-auto p-4">
        <SectionLabel>Connections</SectionLabel>
        <div className="mt-2.5">
          <LocalGraphPanel pageId={targetId} onNavigateToPage={(id) => dispatchOpenEntity("note", id)} />
        </div>
        <SectionLabel count={backlinks.length} className="mt-5 mb-2.5">Linked from</SectionLabel>
        <EntityList>
          {backlinks.map((b) => (
            <li key={`${b.kind}:${b.id}`}>
              <EntityRow kind={b.kind} id={b.id}>{b.label}</EntityRow>
            </li>
          ))}
        </EntityList>
      </PopoverContent>
    </Popover>
  );
}
