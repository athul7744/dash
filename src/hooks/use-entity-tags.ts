"use client";

import { useMemo, type Dispatch, type SetStateAction } from "react";
import { useCachedQuery } from "@/hooks/use-cached-query";

import { useDerivedState } from "@/hooks/use-derived-state";

type TagLink = { entity_id: string; tag_id: string };

export const tagLinksQuery = (ids: readonly string[]) => `SELECT entity_id, tag_id FROM entity_tags WHERE entity_id IN (${ids.map(() => "?").join(",")})`;

/** Tag ids by the entity they are on. */
export function tagIdsByEntity(links: readonly TagLink[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const link of links) {
    if (!link.entity_id || !link.tag_id) continue;
    const ids = map.get(link.entity_id);
    if (ids) ids.push(link.tag_id);
    else map.set(link.entity_id, [link.tag_id]);
  }
  return map;
}

/**
 * Live tag ids for a set of entities, keyed by entity id. Batched — call it once
 * per list with all visible ids rather than once per card. Returns a Map; a
 * missing entity means no tags.
 */
export function useEntityTags(entityIds: string[]): Map<string, string[]> {
  return useEntityTagsState(entityIds).tagIds;
}

/** The same, for a screen that waits for them before it draws. */
export function useEntityTagsState(entityIds: string[]): { tagIds: Map<string, string[]>; isLoading: boolean } {
  // Stabilize on the sorted distinct id set so the query doesn't re-run when the
  // caller passes a new array with the same members.
  const key = useMemo(
    () => Array.from(new Set(entityIds.filter(Boolean))).sort().join(","),
    [entityIds],
  );
  const ids = useMemo(() => (key ? key.split(",") : []), [key]);

  const { data = [], isLoading } = useCachedQuery<TagLink>(
    ids.length
      ? tagLinksQuery(ids)
      : "SELECT NULL AS entity_id, NULL AS tag_id WHERE 0",
    ids,
  );

  const tagIds = useMemo(() => tagIdsByEntity(data), [data]);
  return { tagIds, isLoading };
}

/**
 * Local, editable tag-id state seeded from the batched entity_tags value via a
 * stable joined key — so a re-render never clobbers an in-flight edit, yet a
 * change from elsewhere (or another device) still resyncs. The setter drives the
 * optimistic update while the `setEntityTags` write lands. Used by every card
 * that both displays and edits its tags.
 */
export function useOptimisticTagIds(tagIds: string[]): [string[], Dispatch<SetStateAction<string[]>>] {
  return useDerivedState(tagIds.join(","), (k) => (k ? k.split(",") : []));
}

export type EntityByTag = { entity_id: string; entity_kind: string };

/** Every entity carrying a tag, across all apps — the cross-app "under a tag" view. */
export function useEntitiesByTag(tagId: string | null): EntityByTag[] {
  const { data = [] } = useCachedQuery<EntityByTag>(
    tagId
      ? "SELECT entity_id, entity_kind FROM entity_tags WHERE tag_id = ?"
      : "SELECT NULL AS entity_id, NULL AS entity_kind WHERE 0",
    tagId ? [tagId] : [],
  );
  return data;
}
