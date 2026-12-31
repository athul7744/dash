/**
 * A whole note as text for another app: Markdown, or plain words. Pure, and read
 * from the editor's own document, so what was just typed is in it.
 *
 * The editor has no list: a block under another block is an indented line, which
 * is also how pasted Markdown lists arrive (`markdown-paste.ts`). So a block with
 * a parent leaves as a list item again.
 */

import type { JSONContent } from "@tiptap/core";

import { ENTITY_REF_NODE_TYPE } from "@/lib/links/tokens";
import { DATE_TOKEN_NODE_TYPE } from "@/lib/notes/date-tokens";
import { BLOCK_NODE_TYPE } from "@/lib/notes/editor/block-document";
import { BOOKMARK_EMBED_NODE_TYPE, embedText, TASK_EMBED_NODE_TYPE } from "@/lib/notes/editor/entity-embed";
import { LINK_EMBED_NODE_TYPE, linkEmbedLabel, parseLinkEmbedAttrs } from "@/lib/notes/link-embed";
import { serializeNoteDocumentToMarkdown } from "@/lib/notes/notes-content";

export type NoteFormat = "text" | "markdown";

export interface NoteExport {
  /** The page's icon, when it is an emoji and not one of the app's pictures. */
  emoji?: string | null;
  title: string;
  summary?: string | null;
  tags?: readonly string[];
  document: JSONContent;
}

function plain(node: JSONContent): string {
  const inner = (separator: string) => (node.content ?? []).map(plain).filter(Boolean).join(separator);
  switch (node.type) {
    case "text":
      return node.text ?? "";
    case "hardBreak":
      return "\n";
    case "taskLine":
      return `[${node.attrs?.checked ? "x" : " "}] ${inner("")}`;
    case "table":
    case "blockquote":
    case "doc":
      return inner("\n");
    case "tableRow":
      return (node.content ?? []).map(plain).join("\t");
    case "tableCell":
    case "tableHeader":
      return inner(" ");
    case "horizontalRule":
      return "---";
    case "mathInline":
    case "mathBlock":
      return node.attrs?.latex ?? "";
    case "image":
      return node.attrs?.alt ?? "";
    case ENTITY_REF_NODE_TYPE:
      return node.attrs?.label ?? "";
    case TASK_EMBED_NODE_TYPE:
    case BOOKMARK_EMBED_NODE_TYPE:
      return embedText(node.attrs);
    case DATE_TOKEN_NODE_TYPE:
      return node.attrs?.date ?? "";
    case LINK_EMBED_NODE_TYPE: {
      const embed = parseLinkEmbedAttrs(node.attrs ?? {});
      const label = linkEmbedLabel(embed);
      return label === embed.url ? embed.url : `${label}\n${embed.url}`;
    }
    default:
      return inner("");
  }
}

interface Line {
  text: string;
  /** Part of a list: it stands right under another such line. */
  item: boolean;
}

function lines(blocks: readonly JSONContent[], format: NoteFormat, nested: boolean, indent: number): Line[] {
  return blocks.flatMap((block) => {
    const content = (block.content ?? []).filter((node) => node.type !== BLOCK_NODE_TYPE);
    const children = (block.content ?? []).filter((node) => node.type === BLOCK_NODE_TYPE);
    const isTask = content[0]?.type === "taskLine";
    const item = nested || isTask;
    const doc = { type: "doc", content };
    // A picture kept in Dash has no address another app could open.
    const text = (format === "markdown" ? serializeNoteDocumentToMarkdown(doc).replace(/!\[([^\]]*)\]\(attachment:[^)]*\)/g, "$1") : plain(doc)).trimEnd();
    const pad = " ".repeat(indent);
    const marked = item && !isTask ? `- ${text}` : text;
    const own = text.trim() ? [{ item, text: marked.split("\n").map((line, i) => (i === 0 ? pad : item ? `${pad}  ` : pad) + line).join("\n") }] : [];
    // Under a line that isn't a list item, the list starts at the edge.
    return [...own, ...lines(children, format, true, item && own.length ? indent + 2 : indent)];
  });
}

export function exportNote({ emoji, title, summary, tags = [], document }: NoteExport, format: NoteFormat): string {
  const heading = [emoji, title.trim() || "Untitled note"].filter(Boolean).join(" ");
  const parts: Line[] = [
    { item: false, text: format === "markdown" ? `# ${heading}` : heading },
    ...(summary?.trim() ? [{ item: false, text: summary.trim() }] : []),
    ...(tags.length ? [{ item: false, text: `Tags: ${tags.map((tag) => `#${tag}`).join(", ")}` }] : []),
    ...lines(document.content ?? [], format, false, 0),
  ];
  return parts.reduce((all, part, i) => all + (i === 0 ? "" : part.item && parts[i - 1].item ? "\n" : "\n\n") + part.text, "");
}
