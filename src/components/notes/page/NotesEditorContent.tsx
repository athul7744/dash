"use client";

import type { ReactNode } from "react";
import type { Editor } from "@tiptap/core";

import { SingleBlockEditor } from "@/components/notes/editor/SingleBlockEditor";
import { NOTE_EDITOR_EXTENSIONS } from "@/lib/notes/editor/extensions";
import { readPageBanner } from "@/lib/notes/banner";
import type { NoteText } from "@/lib/notes/note-text";
import type { NoteAttachmentRow, NoteBlockRow } from "@/hooks/use-notes";

import { NoteHead, type NoteHeadProps } from "./NoteHead";
import { AddBannerChip, NotePageBanner } from "./NotePageBanner";
import { NotePageProperties } from "./NotePageProperties";

/** One note, top to bottom: banner, heading, properties, the text, and its foot. */
export function NotesEditorContent({
  pageId,
  blocks,
  attachments,
  pageProperties,
  notePageTitles,
  notePageEmojiByTitle,
  onOpenPageReference,
  onPeekPageReference,
  onSingleEditorChange,
  foot,
  isLocked,
  text,
  ...head
}: Omit<NoteHeadProps, "hasBanner" | "bannerSlot"> & {
  pageId: string;
  blocks: NoteBlockRow[];
  /** Every file on the page: the banner reads its image and its picker from these. */
  attachments: NoteAttachmentRow[];
  pageProperties: Record<string, unknown>;
  text: NoteText;
  notePageTitles: string[];
  notePageEmojiByTitle: Record<string, string | null>;
  onOpenPageReference: (title: string) => void;
  onPeekPageReference?: (title: string, rect: DOMRect) => void;
  onSingleEditorChange?: (editor: Editor | null) => void;
  foot?: ReactNode;
}) {
  const banner = { pageId, pageProperties, attachments };
  // A banner whose file is gone draws nothing, so the icon mustn't climb onto it.
  const bannerId = readPageBanner(pageProperties)?.attachmentId;
  const hasBanner = Boolean(bannerId && attachments.some((attachment) => attachment.id === bannerId));

  return (
    <article className="note-sheet note-arrive min-w-0" data-font={text.font ?? undefined} data-text-size={text.textSize ?? undefined}>
      <div className="max-sm:px-3.5">
        <NotePageBanner {...banner} isLocked={isLocked} />
      </div>
      <div className="px-5 sm:px-0">
        <NoteHead {...head} isLocked={isLocked} hasBanner={hasBanner} bannerSlot={<AddBannerChip {...banner} />} />
        <NotePageProperties pageId={pageId} pageProperties={pageProperties} isLocked={isLocked} />
        <SingleBlockEditor
          pageId={pageId}
          blocks={blocks}
          // The whole note arrives as one.
          animateEntrance={false}
          handlers={{ notePageTitles, notePageEmojiByTitle, onOpenPageReference, onPeekPageReference }}
          onEditorChange={onSingleEditorChange}
          isLocked={isLocked}
          extensions={NOTE_EDITOR_EXTENSIONS}
        />
        {foot}
      </div>
    </article>
  );
}
