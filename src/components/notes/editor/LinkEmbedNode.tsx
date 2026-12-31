"use client";

/**
 * `linkEmbed` — a link rendered as a card: title, description, host, thumbnail.
 * In a note with no lock, `/embed` makes a bookmark instead (`EntityEmbedNode.tsx`), and
 * a card from before that can be made one.
 *
 * An atom in the `blockContent` group, so it lives inside a `block` wrapper like
 * any other block-level content. Its attrs are the whole card (see
 * `link-embed.ts`): nothing is fetched at render time, so a note opens the same
 * offline as online, and the thumbnail resolves through the ordinary attachment
 * chain (`useImageSource`) exactly as an inline image does.
 *
 * `renderText` gives the URL, so the card degrades to the link it was made from
 * wherever plain text is what's stored or exported.
 */

import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { Bookmark, Copy, Ellipsis, Link2, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";

import { LinkForm } from "@/components/notes/editor/LinkForm";
import { copyLink } from "@/components/notes/editor/LinkMenuLayer";
import { useToast } from "@/components/toast/ToastProvider";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useImageSource } from "@/hooks/use-image-source";
import { bookmarkForNote } from "@/lib/bookmarks/fetch-metadata";
import { BOOKMARK_EMBED_NODE_TYPE } from "@/lib/notes/editor/entity-embed";
import { BLOCK_CONTENT_GROUP } from "@/lib/notes/editor/block-schema";
import { refetchLinkEmbed } from "@/lib/notes/editor/link-embed-insert";
import { fileKeeperOf } from "@/lib/notes/editor/file-keeper";
import { deleteEntityAttachments, keepOnlyBlockAttachment } from "@/lib/storage/attachments";
import {
  isEmbeddableUrl,
  LINK_EMBED_NODE_TYPE,
  linkEmbedText,
  mergeLinkEmbedEdit,
  parseLinkEmbedAttrs,
} from "@/lib/notes/link-embed";

function LinkEmbedCard({ node, deleteNode, updateAttributes, editor, getPos }: ReactNodeViewProps) {
  const attrs = parseLinkEmbedAttrs(node.attrs);
  const { url, title, description, host } = attrs;
  const image = useImageSource(attrs.image);
  const { toast } = useToast();
  // Held here so opening it draws the card again, and with it what a read-only note leaves out.
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);

  /**
   * The thumbnail has to be stored against a real block, and the card's own
   * block is the one wrapping this node.
   */
  const owningBlockId = (): string | null => {
    try {
      const pos = getPos();
      if (typeof pos !== "number") return null;
      const blockId = editor.state.doc.resolve(pos).parent.attrs?.blockId;
      return typeof blockId === "string" ? blockId : null;
    } catch {
      return null;
    }
  };

  const save = async (draft: { url: string; text: string }) => {
    const blockId = owningBlockId();
    const keeper = fileKeeperOf(editor.state);
    // Only a changed address is worth a round trip; a relabel is local.
    const refetch = draft.url !== url ? await refetchLinkEmbed(draft.url, blockId, keeper) : null;
    const next = mergeLinkEmbedEdit(attrs, { url: draft.url, title: draft.text }, refetch);
    updateAttributes(next);
    setEditing(false);
    if (refetch?.stored) await keeper.record(refetch.stored);

    if (keeper.tidies) return;

    // Leave the block owning just this card's thumbnail. Not only the one id
    // being replaced: a card edited before this cleaned up still carries those
    // earlier versions, and nothing else will ever reclaim them — the orphan
    // sweep only looks for files with no row, and the rail won't delete a
    // block-owned file because that would strand the block pointing at it.
    if (blockId && next.image) await keepOnlyBlockAttachment(blockId, next.image);
    // A new address with no picture of its own: the block should now own none.
    else if (blockId && attrs.image) await deleteEntityAttachments(blockId);
  };

  const makeBookmark = async () => {
    try {
      const { title: label, ...bookmark } = await bookmarkForNote(url, attrs);
      const pos = getPos();
      if (editor.isDestroyed || typeof pos !== "number") return;
      const blockId = owningBlockId();
      editor.view.dispatch(editor.state.tr.replaceWith(pos, pos + node.nodeSize, editor.schema.nodes[BOOKMARK_EMBED_NODE_TYPE].create({ ...bookmark, label })));
      // Its picture is the bookmark's now, or the bookmark had one of its own.
      if (blockId) await deleteEntityAttachments(blockId);
    } catch {
      toast({ kind: "failed", message: "Couldn't make it a bookmark. Try again." });
    }
  };

  if (editing) {
    return (
      <NodeViewWrapper className="note-link-embed rounded-[18px] border border-border bg-card p-3.5" contentEditable={false}>
        <LinkForm link={{ url, text: title }} textName="Title" canSave={isEmbeddableUrl} onSave={save} onCancel={() => setEditing(false)} />
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper
      className="note-link-embed relative flex overflow-hidden rounded-[18px] border border-border bg-card font-sans transition-colors hover:bg-accent/40 max-sm:flex-col-reverse sm:min-h-26"
      contentEditable={false}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1 pt-1.5 pr-1.5 pb-3.5 pl-4">
        <div className="flex h-11 items-center gap-1.5 text-[13px] text-muted-foreground sm:h-8">
          <Link2 className="size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 truncate">{host || url}</span>
          <DropdownMenu open={isMenuOpen} onOpenChange={setIsMenuOpen}>
            {/* Above the link, which covers the card. */}
            <DropdownMenuTrigger aria-label="Link actions" className="not-in-picture relative z-1 grid size-11 shrink-0 place-items-center rounded-full outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:size-8">
              <Ellipsis className="size-4" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onClick={() => void copyLink(url, toast)}>
                <Copy aria-hidden />
                Copy link
              </DropdownMenuItem>
              {editor.isEditable ? (
                <>
                  <DropdownMenuItem onClick={() => setEditing(true)}>
                    <Pencil aria-hidden />
                    Edit
                  </DropdownMenuItem>
                  {/* Bookmarks aren't encrypted, so a locked note keeps its card. */}
                  {fileKeeperOf(editor.state).tidies ? null : (
                    <DropdownMenuItem onClick={() => void makeBookmark()}>
                      <Bookmark aria-hidden />
                      Make it a bookmark
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => deleteNode()}>
                    <Trash2 aria-hidden />
                    Delete
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {/* The whole card opens the page; the link is only its title, so the menu can sit beside it. */}
        <a
          href={url}
          target="_blank"
          rel="noreferrer noopener"
          title={url}
          className="line-clamp-2 pr-2.5 text-base leading-snug font-semibold text-foreground! no-underline! outline-none after:absolute after:inset-0 after:rounded-[18px] focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
        >
          {title || host || url}
        </a>
        {description ? <span className="line-clamp-2 pr-2.5 text-[13px] leading-normal text-muted-foreground">{description}</span> : null}
      </div>
      {image.url ? (
        // Decorative: the title and description already say what the card is. As wide as a
        // web page's own picture, so its words aren't cut off.
        <span className="relative shrink-0 bg-muted max-sm:aspect-[1.91] sm:w-44">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image.url} alt="" loading="lazy" className="absolute inset-0 size-full! max-w-none! rounded-none! object-cover" />
        </span>
      ) : null}
    </NodeViewWrapper>
  );
}

export const LinkEmbedNode = Node.create({
  name: LINK_EMBED_NODE_TYPE,
  group: BLOCK_CONTENT_GROUP,
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      url: { default: "" },
      title: { default: "" },
      description: { default: "" },
      image: { default: null },
      host: { default: "" },
    };
  },

  parseHTML() {
    return [
      {
        tag: "a[data-link-embed]",
        getAttrs: (el) => {
          const node = el as HTMLElement;
          return {
            url: node.getAttribute("href") || "",
            title: node.getAttribute("data-title") || "",
            description: node.getAttribute("data-description") || "",
            image: node.getAttribute("data-image") || null,
            host: node.getAttribute("data-host") || "",
          };
        },
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const attrs = parseLinkEmbedAttrs(node.attrs);
    return [
      "a",
      mergeAttributes(HTMLAttributes, {
        "data-link-embed": "true",
        href: attrs.url,
        "data-title": attrs.title,
        "data-description": attrs.description,
        "data-image": attrs.image ?? "",
        "data-host": attrs.host,
        target: "_blank",
        rel: "noreferrer noopener",
      }),
      attrs.title || attrs.url,
    ];
  },

  renderText({ node }) {
    return linkEmbedText(parseLinkEmbedAttrs(node.attrs));
  },

  addNodeView() {
    return ReactNodeViewRenderer(LinkEmbedCard);
  },
});
