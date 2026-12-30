import { updateNotePageCustomValue, updateNotePageProperties, type JsonValue } from "@/lib/notes/notes";
import { attachFile, deleteAttachmentById, type AttachOptions } from "@/lib/storage/attachments";

/** Where an open note keeps what isn't its text: a locked one's goes into the encrypted part. */
export interface NoteStore {
  setProperties(pageId: string, changes: Record<string, JsonValue | undefined>): void;
  setCustomValue(pageId: string, definitionId: string, value: JsonValue | undefined): void;
  attach(pageId: string, file: Blob, opts: AttachOptions): Promise<{ id: string }>;
  deleteFile(id: string): Promise<void>;
}

export const PLAIN_NOTE: NoteStore = {
  setProperties: updateNotePageProperties,
  setCustomValue: updateNotePageCustomValue,
  attach: (pageId, file, opts) => attachFile(file, { pageId }, opts),
  deleteFile: (id) => deleteAttachmentById(id),
};
