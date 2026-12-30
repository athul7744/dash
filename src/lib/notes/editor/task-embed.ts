/**
 * A task shown in a note, between the editor and the `blocks` rows.
 *
 * In the editor it is a `taskEmbed` node. A copy of Dash that doesn't know a node can't
 * read the block that holds it and shows the note empty, and an older copy may share
 * these rows. So a row keeps it as a line with a plain link to the task, marked `embed`,
 * which such a copy shows as that link. The link also makes the note one of the task's
 * backlinks, like any other.
 */

import type { JSONContent } from "@tiptap/core";

import { ENTITY_REF_NODE_TYPE } from "@/lib/links/tokens";

export const TASK_EMBED_NODE_TYPE = "taskEmbed";
const EMBED = "task";

export interface TaskEmbedAttrs {
  taskId: string;
  /** The title when it was put here, for when the task isn't on this device. */
  label: string;
}

/** At any depth: a card can be pasted into a quote or a table cell. */
export function stowTaskEmbeds(nodes: JSONContent[]): JSONContent[] {
  return nodes.map((node) => {
    if (node.type === TASK_EMBED_NODE_TYPE) {
      return {
        type: "paragraph",
        attrs: { embed: EMBED },
        content: [{ type: ENTITY_REF_NODE_TYPE, attrs: { kind: "task", id: node.attrs?.taskId, label: node.attrs?.label } }],
      };
    }
    return node.content ? { ...node, content: stowTaskEmbeds(node.content) } : node;
  });
}

export function pourTaskEmbeds(nodes: JSONContent[]): JSONContent[] {
  return nodes.map((node) => {
    const link = node.type === "paragraph" && node.attrs?.embed === EMBED && node.content?.length === 1 ? node.content[0] : null;
    if (link?.type === ENTITY_REF_NODE_TYPE && link.attrs?.kind === "task" && link.attrs.id) {
      return { type: TASK_EMBED_NODE_TYPE, attrs: { taskId: link.attrs.id, label: link.attrs.label ?? "" } };
    }
    return node.content ? { ...node, content: pourTaskEmbeds(node.content) } : node;
  });
}
