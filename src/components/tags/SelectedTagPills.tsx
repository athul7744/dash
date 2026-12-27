"use client";

import { useMemo } from "react";

import { TagPill, useLinkedPills } from "@/components/tags/TagPill";
import { useAllTags, type TagRow } from "@/hooks/use-tags";
import { cn } from "@/lib/shared/utils";

/**
 * An item's tags as wrapping pills, resolved from their ids. Each opens its tag's
 * page. Changing them is a separate control, a `TagSelector` with
 * `showSelectedTags={false}` in the item's own actions.
 */
export function SelectedTagPills({
  tagIds,
  className,
  max,
  linked = max === undefined,
}: {
  tagIds: string[];
  className?: string;
  /** Show only the first N pills, then a `+N` count — for a compact row. */
  max?: number;
  /**
   * Whether the pills are links. Off by default with `max`, since a compact row is
   * a button or link already; pass `false` in a form whose draft a link would drop.
   */
  linked?: boolean;
}) {
  const { tags: allTags } = useAllTags();
  const asLinks = useLinkedPills(linked);
  const tags = useMemo(
    () => tagIds.map((id) => allTags.find((t) => t.id === id)).filter((t): t is TagRow => Boolean(t)),
    [tagIds, allTags],
  );

  if (tags.length === 0) return null;

  const shown = max === undefined ? tags : tags.slice(0, max);
  const hidden = tags.length - shown.length;

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {shown.map((tag) => (
        <TagPill key={tag.id} tag={tag} linked={asLinks} />
      ))}
      {hidden > 0 ? <span className="px-1 text-xs font-medium text-muted-foreground">+{hidden}</span> : null}
    </div>
  );
}
