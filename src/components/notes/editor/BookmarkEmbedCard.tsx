"use client";

import { useQuery } from "@powersync/react";

import { BookmarkCard } from "@/components/bookmarks/BookmarkCard";
import { useArticleWords } from "@/hooks/use-article";
import { toBookmark } from "@/hooks/use-bookmarks";
import { useEntityImages } from "@/hooks/use-entity-image";
import { useEntityTags } from "@/hooks/use-entity-tags";
import type { SystemPageBlockRow } from "@/hooks/use-system-page-blocks";
import type { EntityEmbedAttrs } from "@/lib/notes/editor/entity-embed";

/** A bookmark that is gone leaves a link to its page. */
export function BookmarkEmbedCard({ id, label, url }: EntityEmbedAttrs) {
  const { data = [], isLoading } = useQuery<SystemPageBlockRow>("SELECT id, content, sort_rank FROM blocks WHERE id = ? AND type = 'bookmark' AND deleted_at IS NULL", [id]);
  const tagIds = useEntityTags([id]).get(id);
  const image = useEntityImages([id]).get(id);
  const words = useArticleWords([id]).get(id);

  if (data[0]) return <BookmarkCard bookmark={toBookmark(data[0])} tagIds={tagIds} image={image} words={words} showLinks={false} />;
  return (
    <div className="flex min-h-[92px] items-center gap-3 rounded-[18px] border border-border bg-card px-4 text-base text-muted-foreground">
      <a href={url ?? undefined} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        {label || url || "Untitled bookmark"}
      </a>
      {isLoading ? null : <span className="shrink-0 text-[13px]">Not in Bookmarks</span>}
    </div>
  );
}
