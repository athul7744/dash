"use client";

import { useMemo, type ReactNode } from "react";
import type { Editor } from "@tiptap/core";

import { SingleBlockEditor } from "@/components/notes/editor/SingleBlockEditor";
import { NOTE_EDITOR_EXTENSIONS } from "@/lib/notes/editor/extensions";
import { readPageBanner } from "@/lib/notes/banner";
import { Button } from "@/components/ui/button";
import type { OpenedNote } from "@/hooks/use-locked-note";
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
  text,
  locked,
  onOtherPassword,
  isReadOnly,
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
  /** The note's open lock, which then saves its text and pictures. */
  locked?: OpenedNote | null;
  onOtherPassword?: () => void;
}) {
  const fileExtension = locked?.fileExtension;
  const extensions = useMemo(() => (fileExtension ? [...NOTE_EDITOR_EXTENSIONS, fileExtension] : NOTE_EDITOR_EXTENSIONS), [fileExtension]);
  const banner = { pageId, pageProperties, attachments };
  // A banner whose file is gone draws nothing, so the icon mustn't climb onto it.
  const bannerId = readPageBanner(pageProperties)?.attachmentId;
  const hasBanner = Boolean(bannerId && attachments.some((attachment) => attachment.id === bannerId));

  return (
    <article className="note-sheet note-arrive min-w-0" data-font={text.font ?? undefined} data-text-size={text.textSize ?? undefined}>
      <div className="max-sm:px-3.5">
        <NotePageBanner {...banner} isReadOnly={isReadOnly} />
      </div>
      <div className="px-5 sm:px-0">
        {locked?.note.partProblem ? (
          <div role="status" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] border border-border bg-card px-3.5 py-2.5 text-[15px]">
            <p className="min-w-0 flex-1 basis-60">
              {locked.note.partProblem === "other-password"
                ? "Another device saved part of this note with another password."
                : "Part of this note can’t be opened. It is kept, and the rest is here."}
            </p>
            {locked.note.partProblem === "other-password" ? (
              <Button type="button" variant="outline" onClick={onOtherPassword} className="max-sm:h-11">Enter it</Button>
            ) : null}
          </div>
        ) : null}
        <NoteHead {...head} isReadOnly={isReadOnly} hasBanner={hasBanner} bannerSlot={<AddBannerChip {...banner} />} />
        <NotePageProperties pageId={pageId} pageProperties={pageProperties} isReadOnly={isReadOnly} />
        <SingleBlockEditor
          pageId={pageId}
          blocks={blocks}
          // The whole note arrives as one.
          animateEntrance={false}
          handlers={{ notePageTitles, notePageEmojiByTitle, onOpenPageReference, onPeekPageReference }}
          onEditorChange={onSingleEditorChange}
          isReadOnly={isReadOnly}
          extensions={extensions}
          save={locked?.note.saveBlocks}
        />
        {foot}
      </div>
    </article>
  );
}
