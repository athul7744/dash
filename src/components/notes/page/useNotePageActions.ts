"use client";

import { type Dispatch, type SetStateAction } from "react";
import type { Editor } from "@tiptap/core";

import type { NoteBlockRow, NotePageRow } from "@/hooks/use-notes";
import { setEntityTags } from "@/lib/tags/entity-tags";
import { useToast } from "@/components/toast/ToastProvider";
import { isEmoji } from "@/components/notes/SpriteIcon";
import { assembleDoc } from "@/lib/notes/editor/block-document";
import { exportNote, type NoteFormat } from "@/lib/notes/note-export";
import { copyPicture, NoteTooLongError, pictureOfNote } from "@/lib/notes/note-image";
import { useTrashAction } from "@/hooks/use-trash-action";
import {
  isNotePageTitleAvailable,
  normalizeNotePageTitle,
  toggleNotePageFavorite,
  updateNotePageProperties,
  updateNotePageTitle,
} from "@/lib/notes/notes";

import type { NoteStore } from "@/lib/notes/note-store";

import type { NoteTag } from "./types";

/** What a copied note can be. */
export type CopyFormat = NoteFormat | "image";

type UseNotePageActionsParams = {
  selectedPageId: string | null;
  selectedPage: NotePageRow | null | undefined;
  selectedPageProperties: Record<string, unknown>;
  selectedPageSummary: string | null;
  selectedPageTags: NoteTag[];
  pageTitleDraft: string;
  activePageEmoji: string | null;
  blocks: NoteBlockRow[];
  /** The live editor, which holds what isn't saved yet. */
  getEditor: () => Editor | null;
  setPageTitleDraft: Dispatch<SetStateAction<string>>;
  setPageTitleError: Dispatch<SetStateAction<string | null>>;
  setPageEmojiDraft: Dispatch<SetStateAction<string | null | undefined>>;
  setIsEmojiPickerOpen: Dispatch<SetStateAction<boolean>>;
  onCloseDeleteDialog: () => void;
  onDeleteSuccess: () => void;
  store: NoteStore;
};

export function useNotePageActions({
  selectedPageId,
  selectedPage,
  selectedPageProperties,
  selectedPageSummary,
  selectedPageTags,
  pageTitleDraft,
  activePageEmoji,
  blocks,
  getEditor,
  setPageTitleDraft,
  setPageTitleError,
  setPageEmojiDraft,
  setIsEmojiPickerOpen,
  onCloseDeleteDialog,
  onDeleteSuccess,
  store,
}: UseNotePageActionsParams) {
  const trash = useTrashAction();
  const { toast } = useToast();

  const handleSummaryChange = (summary: string) => {
    if (selectedPageId) store.setProperties(selectedPageId, { summary });
  };

  // Tags live in entity_tags, not among the page's properties.
  const handleTagIdsChange = (tagIds: string[]) => {
    if (selectedPageId) void setEntityTags(selectedPageId, "note", [...new Set(tagIds.map((tagId) => tagId.trim()).filter(Boolean))]);
  };

  const commitPageTitleDraft = async () => {
    if (!selectedPageId) {
      return;
    }

    const normalizedDraft = normalizeNotePageTitle(pageTitleDraft) || "Untitled note";

    if (normalizeNotePageTitle(selectedPage?.title) === normalizedDraft) {
      setPageTitleDraft(normalizedDraft);
      setPageTitleError(null);
      return;
    }

    const isAvailable = await isNotePageTitleAvailable(normalizedDraft, selectedPageId);
    if (!isAvailable) {
      setPageTitleError("Page titles must be unique.");
      setPageTitleDraft(selectedPage?.title ?? "");
      return;
    }

    setPageTitleError(null);
    setPageTitleDraft(normalizedDraft);
    updateNotePageTitle(selectedPageId, normalizedDraft);
  };

  const handleToggleFavorite = () => {
    if (selectedPageId) toggleNotePageFavorite(selectedPageId, selectedPageProperties.favorite === true);
  };

  const handleSelectPageEmoji = (emoji: string | null) => {
    setPageEmojiDraft(emoji);
    if (selectedPageId) updateNotePageProperties(selectedPageId, { emoji });
    setIsEmojiPickerOpen(false);
  };

  const handleDeletePage = () => {
    if (!selectedPageId) return;

    // Soft-delete: moves the page to Trash (recoverable) and shows an undo toast.
    trash("note", selectedPageId, selectedPage?.title ?? undefined);
    onDeleteSuccess();
    onCloseDeleteDialog();
  };

  const noteAs = (format: NoteFormat) =>
    exportNote(
      {
        emoji: activePageEmoji && isEmoji(activePageEmoji) ? activePageEmoji : null,
        title: pageTitleDraft || selectedPage?.title || "",
        summary: selectedPageSummary,
        tags: selectedPageTags.map((tag) => tag.name),
        document:
          getEditor()?.getJSON() ??
          assembleDoc(blocks.map((row) => ({ id: row.id, parent_block_id: row.parent_block_id, sort_rank: row.sort_rank ?? "", type: row.type ?? "text", content: row.content ?? "" }))),
      },
      format,
    );

  const handleCopyDocument = async (format: CopyFormat) => {
    try {
      if (format === "image") {
        const sheet = getEditor()?.view.dom.closest<HTMLElement>(".note-sheet");
        if (!sheet) throw new Error("No open note");
        await copyPicture(pictureOfNote(sheet));
      } else {
        await navigator.clipboard.writeText(noteAs(format));
      }
      toast({ message: { text: "Copied as text", markdown: "Copied as Markdown", image: "Copied as an image" }[format] });
    } catch (error) {
      toast({ message: error instanceof NoteTooLongError ? "This note is too long for one image" : "Couldn't copy the note", kind: "failed" });
    }
  };

  return {
    commitPageTitleDraft,
    handleCopyDocument,
    noteAs,
    handleDeletePage,
    handleSelectPageEmoji,
    handleSummaryChange,
    handleTagIdsChange,
    handleToggleFavorite,
  };
}
