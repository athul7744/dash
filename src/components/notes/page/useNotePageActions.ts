"use client";

import { type Dispatch, type SetStateAction } from "react";

import type { NoteBlockRow, NotePageRow } from "@/hooks/use-notes";
import { setEntityTags } from "@/lib/tags/entity-tags";
import { extractNoteText } from "@/lib/notes/notes-content";
import { useTrashAction } from "@/hooks/use-trash-action";
import {
  isNotePageTitleAvailable,
  normalizeNotePageTitle,
  toggleNotePageFavorite,
  updateNotePageProperties,
  updateNotePageTitle,
} from "@/lib/notes/notes";

import type { NoteTag } from "./types";

type UseNotePageActionsParams = {
  selectedPageId: string | null;
  selectedPage: NotePageRow | null | undefined;
  selectedPageProperties: Record<string, unknown>;
  selectedPageSummary: string | null;
  selectedPageTags: NoteTag[];
  pageTitleDraft: string;
  activePageEmoji: string | null;
  orderedVisibleBlockIds: string[];
  selectedBlockMap: Map<string, NoteBlockRow>;
  setPageTitleDraft: Dispatch<SetStateAction<string>>;
  setPageTitleError: Dispatch<SetStateAction<string | null>>;
  setPageEmojiDraft: Dispatch<SetStateAction<string | null | undefined>>;
  setIsEmojiPickerOpen: Dispatch<SetStateAction<boolean>>;
  onCloseDeleteDialog: () => void;
  onDeleteSuccess: () => void;
};

export function useNotePageActions({
  selectedPageId,
  selectedPage,
  selectedPageProperties,
  selectedPageSummary,
  selectedPageTags,
  pageTitleDraft,
  activePageEmoji,
  orderedVisibleBlockIds,
  selectedBlockMap,
  setPageTitleDraft,
  setPageTitleError,
  setPageEmojiDraft,
  setIsEmojiPickerOpen,
  onCloseDeleteDialog,
  onDeleteSuccess,
}: UseNotePageActionsParams) {
  const trash = useTrashAction();

  const handleSummaryChange = (summary: string) => {
    if (selectedPageId) updateNotePageProperties(selectedPageId, { summary });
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

  const handleCopyDocument = async () => {
    if (!selectedPage) return;

    const lines = [`${activePageEmoji ? `${activePageEmoji} ` : ""}${selectedPage.title?.trim() || "Untitled note"}`];

    if (selectedPageSummary?.trim()) {
      lines.push("", selectedPageSummary.trim());
    }

    if (selectedPageTags.length > 0) {
      lines.push("", `Tags: ${selectedPageTags.map((tag) => `#${tag.name}`).join(", ")}`);
    }

    const blockLines = orderedVisibleBlockIds
      .map((blockId) => {
        const serialized = selectedBlockMap.get(blockId)?.content ?? null;
        return extractNoteText(serialized);
      })
      .filter((text) => text.length > 0);

    if (blockLines.length > 0) {
      lines.push("", ...blockLines.map((text) => `- ${text}`));
    }

    await navigator.clipboard.writeText(lines.join("\n"));
  };

  return {
    commitPageTitleDraft,
    handleCopyDocument,
    handleDeletePage,
    handleSelectPageEmoji,
    handleSummaryChange,
    handleTagIdsChange,
    handleToggleFavorite,
  };
}
