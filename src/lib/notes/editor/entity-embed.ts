/**
 * A task or a bookmark shown in a note, between the editor and the `blocks` rows.
 *
 * In the editor it is a node of its own. A copy of Dash that doesn't know a node can't
 * read the block that holds it and shows the note empty, and an older copy may share
 * these rows. So a row keeps it as a line with a plain link to the item, marked `embed`,
 * which such a copy shows as that link. The link also makes the note one of the item's
 * backlinks, like any other.
 */

import type { JSONContent } from "@tiptap/core";

import { ENTITY_REF_NODE_TYPE } from "@/lib/links/tokens";
import { linkEmbedMarkdown, parseLinkEmbedAttrs } from "@/lib/notes/link-embed";

export const TASK_EMBED_NODE_TYPE = "taskEmbed";
export const BOOKMARK_EMBED_NODE_TYPE = "bookmarkEmbed";
export type EntityEmbedNodeType = typeof TASK_EMBED_NODE_TYPE | typeof BOOKMARK_EMBED_NODE_TYPE;

/** By node: what it shows. */
export const EMBED_KINDS = { [TASK_EMBED_NODE_TYPE]: "task", [BOOKMARK_EMBED_NODE_TYPE]: "bookmark" } as const;

export interface EntityEmbedAttrs {
  id: string;
  /** The title when it was put here, for when the item isn't on this device. */
  label: string;
  /** A bookmark's address, which outlasts the bookmark. */
  url?: string | null;
}

export const isEntityEmbed = (type: unknown): type is EntityEmbedNodeType => typeof type === "string" && type in EMBED_KINDS;

/** Its words: the title, and on a line of its own the address, if it has one. */
export const embedText = (attrs: Record<string, unknown> | null | undefined) => [attrs?.label, attrs?.url].filter(Boolean).join("\n");

export const embedMarkdown = (attrs: Record<string, unknown> | null | undefined) =>
  attrs?.url ? linkEmbedMarkdown(parseLinkEmbedAttrs({ url: attrs.url, title: attrs.label })) : String(attrs?.label ?? "");

/** At any depth: a card can be pasted into a quote or a table cell. */
export function stowEmbeds(nodes: JSONContent[]): JSONContent[] {
  return nodes.map((node) => {
    if (isEntityEmbed(node.type)) {
      const kind = EMBED_KINDS[node.type];
      return {
        type: "paragraph",
        attrs: { embed: kind, ...(node.attrs?.url && { url: node.attrs.url }) },
        content: [{ type: ENTITY_REF_NODE_TYPE, attrs: { kind, id: node.attrs?.id, label: node.attrs?.label } }],
      };
    }
    return node.content ? { ...node, content: stowEmbeds(node.content) } : node;
  });
}

export function pourEmbeds(nodes: JSONContent[]): JSONContent[] {
  return nodes.map((node) => {
    const link = node.type === "paragraph" && node.attrs?.embed && node.content?.length === 1 ? node.content[0] : null;
    if (link?.type === ENTITY_REF_NODE_TYPE && link.attrs?.kind === node.attrs?.embed && link.attrs?.id) {
      const type = Object.keys(EMBED_KINDS).find((key) => EMBED_KINDS[key as EntityEmbedNodeType] === link.attrs!.kind);
      if (type) return { type, attrs: { id: link.attrs.id, label: link.attrs.label ?? "", ...(node.attrs?.url && { url: node.attrs.url }) } };
    }
    return node.content ? { ...node, content: pourEmbeds(node.content) } : node;
  });
}
