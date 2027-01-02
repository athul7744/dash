"use client";

import { ExternalLink, Link2, Trash2 } from "lucide-react";

import { CardPanel, PANEL_BUTTON } from "@/components/shell/CardPanel";
import { Favicon } from "@/components/tasks/Favicon";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/shared/utils";
import { getLinkHost, normalizeUrl } from "@/lib/tasks/tasks";

/** A card's link as its site's icon, or a link icon while there is none. Opens and closes its `LinkPanel`. */
export function LinkButton({ link, open, controls, onToggle }: { link: string; open: boolean; controls: string; onToggle: () => void }) {
  const host = getLinkHost(link);
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={controls}
      title={host ? link : "Add link"}
      aria-label={host ? `Link: ${host.replace(/^www\./, "")}` : "Add link"}
      className={cn(
        "relative grid size-7 shrink-0 place-items-center rounded-lg text-muted-foreground outline-none transition-colors after:absolute after:-inset-1 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-sm:size-9",
        open && "bg-foreground/10 text-foreground",
      )}
    >
      {host ? <Favicon url={link} className="shrink-0" /> : <Link2 className="size-4" aria-hidden />}
    </button>
  );
}

/** Where a card's link is typed, opened or removed. */
export function LinkPanel({
  id,
  link,
  open,
  onClose,
  onLinkChange,
  className,
}: {
  id: string;
  link: string;
  open: boolean;
  onClose: () => void;
  onLinkChange: (value: string) => void;
  className?: string;
}) {
  return (
    <CardPanel
      id={id}
      title="Link"
      open={open}
      onClose={onClose}
      className={className}
      actions={
        getLinkHost(link) ? (
          <>
            <a href={normalizeUrl(link)} target="_blank" rel="noopener noreferrer" aria-label="Open link" title="Open link" className={PANEL_BUTTON}>
              <ExternalLink className="size-4" aria-hidden />
            </a>
            <button
              type="button"
              aria-label="Remove link"
              title="Remove link"
              onClick={() => {
                onLinkChange("");
                onClose();
              }}
              className={cn(PANEL_BUTTON, "hover:text-destructive")}
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          </>
        ) : null
      }
    >
      <Input
        type="url"
        inputMode="url"
        aria-label="Link address"
        placeholder="https://example.com"
        value={link}
        onChange={(event) => onLinkChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          onClose();
        }}
        // Only to type a new one: a phone's keyboard would hide the buttons of one that is there.
        autoFocus={!link}
      />
    </CardPanel>
  );
}
