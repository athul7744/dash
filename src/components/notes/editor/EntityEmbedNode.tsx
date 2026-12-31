"use client";

/**
 * A task or a bookmark, as its own card in a note. The note holds only its id: what is
 * changed here is changed there.
 * How it is stored: `lib/notes/editor/entity-embed.ts`.
 */

import type { ComponentType } from "react";
import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";

import { REF_KIND_APP } from "@/lib/links/tokens";
import { BLOCK_CONTENT_GROUP } from "@/lib/notes/editor/block-schema";
import { BOOKMARK_EMBED_NODE_TYPE, EMBED_KINDS, embedText, TASK_EMBED_NODE_TYPE, type EntityEmbedAttrs, type EntityEmbedNodeType } from "@/lib/notes/editor/entity-embed";

import { BookmarkEmbedCard } from "./BookmarkEmbedCard";
import { TaskEmbedCard } from "./TaskEmbedCard";

function embedNode(name: EntityEmbedNodeType, Card: ComponentType<EntityEmbedAttrs>) {
  const kind = EMBED_KINDS[name];
  const tag = `data-${kind}-embed`;

  function EmbedView({ node }: ReactNodeViewProps) {
    return (
      <NodeViewWrapper className="note-entity-embed font-sans" data-app={REF_KIND_APP[kind]} contentEditable={false}>
        <Card {...(node.attrs as EntityEmbedAttrs)} />
      </NodeViewWrapper>
    );
  }

  return Node.create({
    name,
    group: BLOCK_CONTENT_GROUP,
    atom: true,
    selectable: true,
    draggable: false,

    addAttributes: () => ({ id: { default: "" }, label: { default: "" }, url: { default: null } }),

    parseHTML: () => [
      {
        tag: `div[${tag}]`,
        getAttrs: (element) => ({ id: element.getAttribute(tag) ?? "", label: element.textContent ?? "", url: element.getAttribute("data-url") }),
      },
    ],

    renderHTML: ({ node }) => ["div", mergeAttributes({ [tag]: node.attrs.id, "data-url": node.attrs.url }), node.attrs.label || `Untitled ${kind}`],

    renderText: ({ node }) => embedText(node.attrs),

    addNodeView: () => ReactNodeViewRenderer(EmbedView),
  });
}

export const TaskEmbedNode = embedNode(TASK_EMBED_NODE_TYPE, TaskEmbedCard);
export const BookmarkEmbedNode = embedNode(BOOKMARK_EMBED_NODE_TYPE, BookmarkEmbedCard);
