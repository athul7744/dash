"use client";

import { createContext, useContext } from "react";

import { PLAIN_NOTE, type NoteStore } from "@/lib/notes/note-store";

export const NoteStoreContext = createContext<NoteStore>(PLAIN_NOTE);

/** The store of the note this is drawn in. */
export const useNoteStore = () => useContext(NoteStoreContext);
