"use client";

import { useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Pencil, Plus, X } from "lucide-react";

import { EntityList, EntityRow } from "@/components/links/EntityRow";
import { MoreMenu } from "@/components/shell/AppBar";
import { EmptyState } from "@/components/shell/EmptyState";
import { SectionLabel } from "@/components/shell/SectionLabel";
import { goToTags, TagLink } from "@/components/tags/TagLink";
import { TagPageSkeleton } from "@/components/tags/TagSkeletons";
import { TAGGED_KIND_LOOK } from "@/components/tags/kinds";
import { useTaggedItems, type TaggedGroup, type TaggedItem } from "@/hooks/use-tagged-items";
import type { TagRow } from "@/hooks/use-tags";
import { cn } from "@/lib/shared/utils";
import { parseTagView, TAGGED_KINDS, tagHref, thingCount, type TaggedKind } from "@/lib/tags/tagged-items";
import { getTagColorClasses, getTagDotClass } from "@/lib/tasks/colors";

const CHIP =
  "relative inline-flex h-[38px] shrink-0 items-center gap-2 rounded-full border px-3.5 font-heading text-[15px] leading-none font-semibold whitespace-nowrap outline-none transition-[filter] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring after:absolute after:-inset-y-[3px] after:inset-x-0";

const SCROLL_ROW = "flex gap-[7px] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

/**
 * Everything that carries one tag, grouped by what it is. The kind on show and the
 * tags it is narrowed to live in the address, so the back button steps out of them
 * and a link to a narrowed page can be kept.
 */
export function TagPage({ tag, tags, onEdit, menuItems }: { tag: TagRow; tags: TagRow[]; onEdit: () => void; menuItems: ReactNode }) {
  const view = parseTagView(useSearchParams(), tag.id);
  const [expanded, setExpanded] = useState<ReadonlySet<TaggedKind>>(new Set());

  const byId = (id: string) => tags.find((candidate) => candidate.id === id);
  // A tag deleted since the address was made can't narrow anything, and would
  // leave a page of nothing with no chip to take off.
  const narrowed = view.with.map(byId).filter((other): other is TagRow => !!other);
  const narrowedIds = narrowed.map((other) => other.id);
  const picked = [tag.id, ...narrowedIds];

  const { groups, counts, total, coTags, isLoading } = useTaggedItems(picked, view.kind, expanded);

  const show = (next: { with?: string[]; kind?: TaggedKind | null }) => goToTags(tagHref(tag.id, { with: narrowedIds, kind: view.kind, ...next }));

  if (isLoading) return <TagPageSkeleton />;

  const kinds = TAGGED_KINDS.filter((kind) => counts[kind] || kind === view.kind);
  const others = coTags.flatMap(({ id, count }) => {
    const other = byId(id);
    return other ? [{ tag: other, count }] : [];
  });

  return (
    <div className="skeleton-settle-in">
      <header className="border-b border-border px-4 pt-[env(safe-area-inset-top,0px)] sm:px-9 sm:pt-7 md:border-0">
        <div className="flex h-13 items-center max-sm:-mr-2.5 sm:-mt-3 md:hidden">
          <TagLink href="/tags" className="-ml-1 flex h-11 items-center gap-2 rounded-full pr-3 pl-1 font-heading text-base leading-none font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ArrowLeft className="size-5" aria-hidden />
            Tags
          </TagLink>
          <span className="flex-1" />
          <button type="button" onClick={onEdit} aria-label="Edit this tag" className="grid size-11 place-items-center rounded-full text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:hidden">
            <Pencil className="size-[19px]" aria-hidden />
          </button>
          <span className="sm:hidden">
            <MoreMenu items={menuItems} current="tags" placement="phone" />
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 sm:gap-y-2">
          <h1 className="mt-1.5 flex min-w-0 items-center gap-3 font-heading text-[40px] leading-[1.05] font-bold tracking-[-0.03em] max-sm:w-full sm:mt-0 sm:gap-3.5 sm:text-[52px]">
            <span aria-hidden className={cn("size-[22px] shrink-0 rounded-[7px] sm:size-7 sm:rounded-[9px]", getTagDotClass(tag.color || "slate"))} />
            <span className="min-w-0 break-words">{tag.name}</span>
          </h1>
          <div className="flex min-h-10 flex-wrap items-center gap-2 sm:self-end">
            <span role="status" className="font-serif text-[17px] leading-none text-muted-foreground sm:text-lg">{thingCount(total)}</span>
            {narrowed.map((other) => (
              <button
                key={other.id}
                type="button"
                aria-label={`Stop narrowing to ${other.name}`}
                onClick={() => show({ with: narrowedIds.filter((id) => id !== other.id) })}
                className={cn(CHIP, getTagColorClasses(other.color || "slate"))}
              >
                {other.name}
                <X className="size-[15px]" strokeWidth={2.6} aria-hidden />
              </button>
            ))}
          </div>
        </div>

        {total > 0 || view.kind ? (
          <div role="group" aria-label="Only show" className={cn(SCROLL_ROW, "-mx-4 mt-1 px-4 pt-1.5 pb-3 sm:mx-0 sm:mt-4 sm:flex-wrap sm:px-0 sm:pb-0")}>
            <KindPill label="All" count={total} on={view.kind === null} onPick={() => show({ kind: null })} />
            {kinds.map((kind) => (
              <KindPill
                key={kind}
                app={TAGGED_KIND_LOOK[kind].app}
                label={TAGGED_KIND_LOOK[kind].label}
                count={counts[kind] ?? 0}
                on={view.kind === kind}
                onPick={() => show({ kind })}
              />
            ))}
          </div>
        ) : null}
      </header>

      <div className="px-4 pt-4 pb-[var(--mobile-bottom-fab-clearance)] sm:px-9 sm:pt-3.5 sm:pb-16">
        {others.length > 0 ? (
          <div role="group" aria-label="Narrow to" className="flex items-center gap-2 sm:items-start">
            <span className="shrink-0 text-[13px] text-muted-foreground sm:mr-1 sm:leading-[38px] sm:text-sm">Narrow to</span>
            <div className={cn(SCROLL_ROW, "-mr-4 min-w-0 py-1 pr-4 sm:mr-0 sm:flex-wrap sm:overflow-visible sm:p-0")}>
              {others.map(({ tag: other, count }) => (
                <button
                  key={other.id}
                  type="button"
                  aria-label={`Narrow to ${other.name}, ${thingCount(count)}`}
                  // The kind on show may have nothing in common with the new tag.
                  onClick={() => show({ with: [...narrowedIds, other.id], kind: null })}
                  className={cn(CHIP, getTagColorClasses(other.color || "slate"))}
                >
                  <Plus className="size-3.5" strokeWidth={2.6} aria-hidden />
                  {other.name}
                  <span className="font-sans text-[13px] font-medium opacity-80">{count}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {groups.length === 0 ? (
          <EmptyState className="mt-4">
            {narrowed.length > 0
              ? "Nothing carries all of these tags."
              : view.kind
                ? `No ${TAGGED_KIND_LOOK[view.kind].label.toLowerCase()} with this tag.`
                : "Nothing has this tag yet. Add it to a task, note, bookmark, event or day and it shows up here."}
          </EmptyState>
        ) : (
          <div className={cn("gap-x-[22px]", groups.length > 1 ? "xl:columns-2" : "max-w-3xl")}>
            {groups.map((group) => (
              <TaggedGroupSection
                key={group.kind}
                group={group}
                hide={picked}
                byId={byId}
                onShowAll={() => setExpanded((current) => new Set(current).add(group.kind))}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function KindPill({ app, label, count, on, onPick }: { app?: string; label: string; count: number; on: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      data-app={app}
      aria-pressed={on}
      onClick={onPick}
      className={cn(
        "relative h-[38px] shrink-0 rounded-full px-[15px] font-heading text-[15px] leading-none font-semibold whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring after:absolute after:-inset-y-[3px] after:inset-x-0",
        on ? (app ? "bg-app text-on-app" : "bg-foreground text-background") : "bg-muted text-muted-foreground hover:text-foreground",
      )}
    >
      {label} <span className="font-sans text-[13px] font-medium opacity-80">{count}</span>
    </button>
  );
}

function TaggedGroupSection({
  group,
  hide,
  byId,
  onShowAll,
}: {
  group: TaggedGroup;
  /** Tags every row here has, so a dot for one would say nothing. */
  hide: readonly string[];
  byId: (id: string) => TagRow | undefined;
  onShowAll: () => void;
}) {
  const look = TAGGED_KIND_LOOK[group.kind];
  const hidden = group.count - group.items.length;

  return (
    <section aria-label={look.label} className="break-inside-avoid pt-6 sm:pt-[22px]">
      <SectionLabel app={look.app} count={group.count} className="mb-2.5">{look.label}</SectionLabel>
      <EntityList>
        {group.items.map((item) => (
          <li key={item.id}>
            <TaggedRow item={item} others={item.tagIds.filter((id) => !hide.includes(id)).map(byId).filter((other): other is TagRow => !!other)} />
          </li>
        ))}
        {hidden > 0 ? (
          <li>
            <button type="button" onClick={onShowAll} className="h-11 w-full px-3.5 text-left text-sm font-semibold text-muted-foreground outline-none transition-colors hover:bg-accent/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
              Show all {group.count}
            </button>
          </li>
        ) : null}
      </EntityList>
    </section>
  );
}

function TaggedRow({ item, others }: { item: TaggedItem; others: TagRow[] }) {
  const look = TAGGED_KIND_LOOK[item.kind];
  return (
    <EntityRow
      kind={look.refKind}
      id={item.id}
      href={item.href}
      tile={look}
      done={item.done}
      detail={item.late ? <span className="text-red-600 dark:text-red-400">{item.detail}</span> : item.detail}
      trailing={
        others.length > 0 ? (
          <span role="img" aria-label={`Also ${others.map((other) => other.name).join(", ")}`} className="flex gap-1">
            {others.map((other) => (
              <span key={other.id} title={other.name ?? undefined} className={cn("size-2.5 rounded-full", getTagDotClass(other.color || "slate"))} />
            ))}
          </span>
        ) : null
      }
    >
      {item.title}
    </EntityRow>
  );
}
