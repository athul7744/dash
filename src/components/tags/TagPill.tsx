"use client";

import { createContext, useContext } from "react";
import Link from "next/link";

import { cn } from "@/lib/shared/utils";
import { tagHref } from "@/lib/tags/tagged-items";
import { getTagColorClasses } from "@/lib/tasks/colors";

/**
 * True where a pill must not be a link: inside a control that is itself a button,
 * such as a `TagSelector` trigger that wears the pills, or in a form whose unsaved
 * fields a link would throw away.
 */
const InsideControl = createContext(false);
export const PlainTagPills = InsideControl.Provider;

/** Whether pills here may be links: what the caller asked for, unless a button holds them. */
export function useLinkedPills(linked: boolean): boolean {
  return !useContext(InsideControl) && linked;
}

interface TagPillProps {
  tag: { id: string; name: string | null; color: string | null };
  /** Open the tag's page when pressed. Off where the pill is only a label. */
  linked?: boolean;
  size?: "sm" | "md";
  className?: string;
}

/** A tag, in its own colour. One look everywhere; as a link it opens everything that carries it. */
export function TagPill({ tag, linked = false, size = "sm", className }: TagPillProps) {
  const asLink = useLinkedPills(linked);
  const pill = cn(
    "inline-block max-w-full shrink-0 truncate rounded-[7px] px-2 py-[3px] leading-[1.2] font-semibold whitespace-nowrap",
    size === "md" ? "text-sm" : "text-xs",
    getTagColorClasses(tag.color || "slate"),
    className,
  );
  if (!asLink) return <span className={pill}>{tag.name}</span>;

  return (
    <Link
      href={tagHref(tag.id)}
      // A list of cards shows dozens of these; fetching each one's page ahead
      // would push the app's own screens out of the offline cache.
      prefetch={false}
      aria-label={`Everything tagged ${tag.name}`}
      // Cards often take the press themselves, and lay their content over a link
      // of their own with pointer events off.
      onClick={(event) => event.stopPropagation()}
      className="group/tag pointer-events-auto -my-2.5 inline-flex max-w-full shrink-0 py-2.5 outline-none"
    >
      <span className={cn(pill, "transition-[filter] group-hover/tag:brightness-110 group-focus-visible/tag:ring-2 group-focus-visible/tag:ring-ring")}>{tag.name}</span>
    </Link>
  );
}
