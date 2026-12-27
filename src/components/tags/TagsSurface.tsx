"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Pencil, Plus } from "lucide-react";

import { AppHeader } from "@/components/AppHeader";
import { EmptyState } from "@/components/shell/EmptyState";
import { TagEditor, type TagEditorTarget } from "@/components/tags/TagEditor";
import { TagLink } from "@/components/tags/TagLink";
import { TagPage } from "@/components/tags/TagPage";
import { TagPill } from "@/components/tags/TagPill";
import { TagsFrame } from "@/components/tags/TagsFrame";
import { TagIndexSkeleton, TagListSkeleton, TagPageSkeleton } from "@/components/tags/TagSkeletons";
import { TAGGED_KIND_LOOK } from "@/components/tags/kinds";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useTagUsage } from "@/hooks/use-tagged-items";
import { useAllTags, type TagRow } from "@/hooks/use-tags";
import { tagsApp } from "@/lib/shared/destinations";
import { cn } from "@/lib/shared/utils";
import { TAGGED_KINDS, tagHref, tagIdFromPath, thingCount, type TagUsage } from "@/lib/tags/tagged-items";
import { getTagDotClass } from "@/lib/tasks/colors";

/**
 * `/tags` and `/tags/<id>`. One surface for both, held by the layout: it reads the
 * tag off the address, so moving between tags keeps the list where it was, needs
 * no server, and one prerendered page can stand in offline for a tag never
 * opened before (see `offline-shells.ts`).
 */
export function TagsSurface() {
  const pathname = usePathname();
  const router = useRouter();
  const tagId = tagIdFromPath(pathname);
  const { tags, isLoading } = useAllTags();
  const { usage, isLoading: usageLoading } = useTagUsage();
  const [editing, setEditing] = useState<TagEditorTarget | null>(null);
  const tag = tagId ? tags.find((candidate) => candidate.id === tagId) : undefined;

  const add = () => setEditing("new");

  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden bg-background">
      <AppHeader
        app={tagsApp}
        phoneTitle={tagId ? "none" : "bar"}
        back={() => (window.history.length > 1 ? router.back() : router.push("/"))}
        mainAction={tagId ? undefined : { label: "New tag", icon: Plus, onClick: add }}
        actions={
          tag ? (
            <Button variant="ghost" onClick={() => setEditing(tag)}>
              <Pencil aria-hidden />
              Edit tag
            </Button>
          ) : null
        }
      />
      <TagsFrame
        aside={isLoading ? <TagListSkeleton /> : <TagList tags={tags} usage={usage} current={tagId} onAdd={add} />}
      >
        {isLoading ? (
          tagId ? <TagPageSkeleton /> : <TagIndexSkeleton />
        ) : !tagId ? (
          usageLoading ? <TagIndexSkeleton /> : <TagIndex tags={tags} usage={usage} onAdd={add} onEdit={setEditing} />
        ) : tag ? (
          <TagPage
            // A different tag is a different page: it starts at the top, with its
            // long groups folded.
            key={tag.id}
            tag={tag}
            tags={tags}
            onEdit={() => setEditing(tag)}
            menuItems={
              <DropdownMenuItem onClick={() => setEditing(tag)}>
                <Pencil aria-hidden />
                Edit tag
              </DropdownMenuItem>
            }
          />
        ) : (
          <div className="p-4 pt-[calc(env(safe-area-inset-top,0px)+1rem)] sm:p-9">
            <EmptyState action={<TagLink href="/tags" className="text-sm font-semibold underline underline-offset-4">All tags</TagLink>}>
              This tag is gone.
            </EmptyState>
          </div>
        )}
      </TagsFrame>

      <TagEditor
        target={editing}
        onClose={() => setEditing(null)}
        onDeleted={(id) => {
          // Replaced, so Back doesn't lead to a tag that is gone.
          if (id === tagId) window.history.replaceState(null, "", "/tags");
        }}
      />
    </div>
  );
}

/** The desktop's list of tags, by name, so each keeps its place as its count moves. */
function TagList({ tags, usage, current, onAdd }: { tags: TagRow[]; usage: Map<string, TagUsage>; current: string | null; onAdd: () => void }) {
  return (
    <>
      <div className="flex items-center pb-1.5 pl-2.5">
        <h2 className="flex-1 font-heading text-lg leading-none font-bold">
          <TagLink href="/tags" aria-current={current === null ? "page" : undefined} className="rounded-md outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">Tags</TagLink>
        </h2>
        <button type="button" onClick={onAdd} aria-label="New tag" title="New tag" className="grid size-10 place-items-center rounded-full text-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
          <Plus className="size-[19px]" aria-hidden />
        </button>
      </div>
      <ul>
        {tags.map((tag) => (
          <li key={tag.id}>
            <TagLink
              href={tagHref(tag.id)}
              aria-current={tag.id === current ? "page" : undefined}
              className={cn(
                "flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                tag.id === current && "bg-accent",
              )}
            >
              <span aria-hidden className={cn("size-3 shrink-0 rounded-full", getTagDotClass(tag.color || "slate"))} />
              <span className="min-w-0 flex-1 truncate">{tag.name}</span>
              <span className="text-[13px] text-muted-foreground tabular-nums">{usage.get(tag.id)?.total ?? 0}</span>
            </TagLink>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Every tag with how much it holds, the fullest first, and a bar of what that is. */
function TagIndex({ tags, usage, onAdd, onEdit }: { tags: TagRow[]; usage: Map<string, TagUsage>; onAdd: () => void; onEdit: (tag: TagRow) => void }) {
  if (tags.length === 0) {
    return (
      <div className="p-4 sm:p-9">
        <EmptyState action={<Button onClick={onAdd}>Add a tag</Button>}>No tags yet. One tag can hold tasks, notes, bookmarks, events and days.</EmptyState>
      </div>
    );
  }

  const total = (tag: TagRow) => usage.get(tag.id)?.total ?? 0;
  // `tags` arrives by name, and the sort is stable, so ties stay in that order.
  const ordered = [...tags].sort((a, b) => total(b) - total(a));
  const most = Math.max(1, total(ordered[0]));
  const kinds = TAGGED_KINDS.filter((kind) => kind !== "quote" || tags.some((tag) => usage.get(tag.id)?.byKind.quote));

  return (
    <div className="skeleton-settle-in px-4 pt-4 pb-[var(--mobile-bottom-fab-clearance)] sm:px-9 sm:pt-7 sm:pb-16">
      <div className="max-w-3xl">
        <ul aria-label="Bar colors" className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[13px] text-muted-foreground">
          {kinds.map((kind) => (
            <li key={kind} data-app={TAGGED_KIND_LOOK[kind].app} className="flex items-center gap-1.5">
              <span aria-hidden className="h-[5px] w-3 rounded-full bg-app" />
              {TAGGED_KIND_LOOK[kind].label}
            </li>
          ))}
        </ul>
        <ul className="mt-4 divide-y divide-border rounded-[18px] border border-border bg-card pr-1 pl-4">
          {ordered.map((tag) => {
            const count = total(tag);
            const byKind = usage.get(tag.id)?.byKind ?? {};
            const split = kinds.filter((kind) => byKind[kind]);
            return (
              <li key={tag.id} className="flex min-h-[68px] items-center">
                <TagLink href={tagHref(tag.id)} className="-ml-2 min-w-0 flex-1 rounded-xl py-3 pl-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="flex items-center gap-2.5">
                    <TagPill tag={tag} size="md" className="shrink" />
                    <span className="shrink-0 text-[13px] text-muted-foreground">{count ? thingCount(count) : "Not used yet"}</span>
                    <span className="sr-only">
                      {split.map((kind) => `${byKind[kind]} in ${TAGGED_KIND_LOOK[kind].label}`).join(", ")}
                    </span>
                  </span>
                  {count ? (
                    <span aria-hidden className="mt-2.5 flex gap-0.5" style={{ width: `${Math.max(4, Math.round((100 * count) / most))}%` }}>
                      {split.map((kind) => (
                        <span key={kind} data-app={TAGGED_KIND_LOOK[kind].app} className="h-[5px] min-w-[3px] rounded-full bg-app" style={{ flexGrow: byKind[kind], flexBasis: 0 }} />
                      ))}
                    </span>
                  ) : null}
                </TagLink>
                <button type="button" onClick={() => onEdit(tag)} aria-label={`Edit ${tag.name}`} className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                  <Pencil className="size-[17px]" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
