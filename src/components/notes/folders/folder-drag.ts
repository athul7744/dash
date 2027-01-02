"use client";

import { useState, type DragEvent } from "react";

import { useToast } from "@/components/toast/ToastProvider";
import { folderProblem, moveItems, setPageFolder } from "@/lib/notes/folders";

/**
 * Dragging a note or a folder onto a folder, with a mouse. A phone has the picker
 * instead: a long press there already opens the link's own menu.
 */
const TYPES = { note: "application/x-dash-note", folder: "application/x-dash-folder" } as const;

export function dragProps(kind: keyof typeof TYPES, id: string) {
  return {
    draggable: true,
    onDragStart: (event: DragEvent) => {
      event.dataTransfer.setData(TYPES[kind], id);
      event.dataTransfer.effectAllowed = "move";
    },
  };
}

const carriesOurs = (event: DragEvent) => Object.values(TYPES).some((type) => event.dataTransfer.types.includes(type));

/** Make something take notes and folders for `folderId`; null is the top level. */
export function useFolderDrop(folderId: string | null) {
  const { toast } = useToast();
  const [isOver, setIsOver] = useState(false);

  const drop = async (event: DragEvent) => {
    const noteId = event.dataTransfer.getData(TYPES.note);
    const movedId = event.dataTransfer.getData(TYPES.folder);
    try {
      if (noteId) await setPageFolder(noteId, folderId);
      else if (movedId && movedId !== folderId) await moveItems({ folderIds: [movedId], pageIds: [] }, folderId);
    } catch (error) {
      toast({ message: folderProblem(error, noteId ? "Couldn't move the note" : "Couldn't move the folder"), kind: "failed" });
    }
  };

  return {
    isOver,
    dropProps: {
      onDragOver: (event: DragEvent) => {
        if (!carriesOurs(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setIsOver(true);
      },
      onDragLeave: () => setIsOver(false),
      onDrop: (event: DragEvent) => {
        setIsOver(false);
        if (!carriesOurs(event)) return;
        event.preventDefault();
        void drop(event);
      },
    },
  };
}
