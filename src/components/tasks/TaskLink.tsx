"use client";

import * as React from "react";
import { Link2, ExternalLink, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/shared/utils";
import { getLinkHost, normalizeUrl } from "@/lib/tasks/tasks";
import { Favicon } from "@/components/tasks/Favicon";

interface TaskLinkProps {
  link: string;
  onLinkChange: (value: string) => void;
  /** The site's icon without its name, where there is no room for both. */
  iconOnly?: boolean;
  /** Opens the editor at once, for a chip that a menu item brings up. */
  defaultOpen?: boolean;
  /** The editor closed. */
  onClose?: () => void;
}

/**
 * Combined favicon + domain chip that opens an inline editor popover. When a link
 * is set the chip shows the favicon and domain; clicking it opens an editor with
 * an open-in-browser button (left), the editable URL (center), and a remove button
 * (right). With no link set, the chip is an "add link" button.
 */
export function TaskLink({ link, onLinkChange, iconOnly = false, defaultOpen = false, onClose }: TaskLinkProps) {
  const [isOpen, setIsOpen] = React.useState(defaultOpen);
  const changeOpen = (open: boolean) => {
    setIsOpen(open);
    if (!open) onClose?.();
  };
  const host = getLinkHost(link);
  const domain = host?.replace(/^www\./, "");

  return (
    <Popover open={isOpen} onOpenChange={changeOpen}>
      <PopoverTrigger
        title={host ? link : "Add link"}
        aria-label={host ? `Link: ${domain}` : "Add link"}
        className={cn(
          "relative flex h-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-[color,background-color,opacity] after:absolute after:-inset-1 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-sm:h-9 max-sm:min-w-9",
          host
            ? "max-w-[10rem] gap-1.5 px-1.5 text-[13px]"
            : "w-7"
        )}
      >
        {host ? (
          <>
            <Favicon url={link} className="shrink-0" />
            {iconOnly ? null : <span className="hidden truncate sm:inline">{domain}</span>}
          </>
        ) : (
          <Link2 className="size-4" aria-hidden />
        )}
      </PopoverTrigger>
      <PopoverContent className="w-80 p-1.5" align="end">
        <div className="flex items-center gap-1">
          {host && (
            <a
              href={normalizeUrl(link)}
              target="_blank"
              rel="noopener noreferrer"
              title="Open in browser"
              className="flex size-9 max-sm:size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-primary transition-colors"
            >
              <ExternalLink className="h-4 w-4" />
            </a>
          )}
          <Input
            type="url"
            inputMode="url"
            placeholder="https://example.com"
            value={link}
            onChange={(e) => onLinkChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                changeOpen(false);
              }
            }}
            autoFocus
            className="flex-1"
          />
          {host && (
            <button
              type="button"
              title="Remove link"
              onClick={() => { onLinkChange(""); changeOpen(false); }}
              className="flex size-9 max-sm:size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-destructive transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
