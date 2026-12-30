"use client";

/**
 * One entity as a list row: a tile saying which app it belongs to, a label, and
 * whatever detail the surface adds.
 *
 * Opening it works the way an inline `[[ ]]` chip does — `dispatchOpenEntity`,
 * which the command palette turns into navigation (notes, days) or the shared
 * popup (tasks, bookmarks, quotes, events). Pass `href` for a kind that simply
 * navigates, and the row becomes a real link so middle-click and open-in-new-tab
 * keep working.
 *
 * Anything listing kinds side by side should use this rather than choosing its own
 * icons: the icon and accent then stay tied to `tokens.ts`, so a new kind reaches
 * every list at once.
 */

import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

import { dispatchOpenEntity } from "@/components/links/EntityRefNode";
import { EntityTile } from "@/components/shell/EntityTile";
import { REF_KIND_APP, REF_KIND_ICON, type RefKind } from "@/lib/links/tokens";
import { cn } from "@/lib/shared/utils";

interface EntityRowProps {
  kind: RefKind;
  id: string;
  /** The label — a string, or richer content such as an action verb. */
  children: ReactNode;
  /** A second line, under the label. */
  detail?: ReactNode;
  /** Right-aligned detail: a time, a due label, a state. */
  trailing?: ReactNode;
  /** Struck through and dimmed — something already finished. */
  done?: boolean;
  /** Where the row goes, for kinds that navigate rather than open a popup. */
  href?: string;
  /** A tile other than the kind's own, for something that has no kind: a highlight is reached through its day. */
  tile?: { app: string; icon: LucideIcon };
  className?: string;
}

/**
 * The row's own box. On its own it is a card; inside an `EntityList` it gives its
 * border up to the list. Exported for a surface that lists the same entities but
 * needs the row itself to do something else (open an editor rather than navigate),
 * so the two still look like one list.
 */
const ENTITY_ROW_CLASS =
  "flex min-h-[60px] w-full items-center gap-3 rounded-[18px] border border-border bg-card px-3.5 py-2 text-left text-sm transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring in-data-[slot=entity-list]:rounded-none in-data-[slot=entity-list]:border-0 in-data-[slot=entity-list]:bg-transparent";

/**
 * One card holding many rows, with a hairline between them. Each child is an
 * `<li>` wrapping a row.
 */
export function EntityList({ className, ...props }: ComponentProps<"ul">) {
  return (
    <ul
      data-slot="entity-list"
      className={cn(
        "overflow-hidden rounded-[18px] border border-border bg-card [&>*]:relative [&>*+*]:before:absolute [&>*+*]:before:inset-x-3.5 [&>*+*]:before:top-0 [&>*+*]:before:h-px [&>*+*]:before:bg-border",
        className,
      )}
      {...props}
    />
  );
}

export function EntityRow({ kind, id, children, detail, trailing, done, href, tile, className }: EntityRowProps) {
  const body = (
    <>
      <EntityTile app={tile?.app ?? REF_KIND_APP[kind]} icon={tile?.icon ?? REF_KIND_ICON[kind]} />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-base leading-[1.3] font-semibold", done && "text-muted-foreground line-through")}>{children}</span>
        {detail ? <span className="block truncate text-[13px] leading-[1.4] text-muted-foreground">{detail}</span> : null}
      </span>
      {trailing ? <span className="shrink-0 text-[13px] text-muted-foreground">{trailing}</span> : null}
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        // A plain press opens a note the way its chip does, which reads it first.
        onNavigate={(event) => {
          if (kind !== "note") return;
          event.preventDefault();
          dispatchOpenEntity(kind, id);
        }}
        className={cn(ENTITY_ROW_CLASS, className)}
      >
        {body}
      </Link>
    );
  }

  return (
    <button type="button" onClick={() => dispatchOpenEntity(kind, id)} className={cn(ENTITY_ROW_CLASS, className)}>
      {body}
    </button>
  );
}
