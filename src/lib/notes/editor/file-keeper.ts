import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";

import { discardStoredBytes, insertAttachmentRow, storeFileBytes, type AttachOptions, type StoredBytes } from "@/lib/storage/attachments";

/** Where the pictures put into a document are kept. */
export interface FileKeeper {
  store(file: Blob, blockId: string, opts: AttachOptions): Promise<StoredBytes>;
  /** Makes a stored file real. Only once the block that shows it is saved. */
  record(stored: StoredBytes): Promise<unknown>;
  discard(stored: StoredBytes): Promise<void>;
  /** Whether it deletes by itself what no block shows any more. */
  tidies: boolean;
}

export const PLAIN_FILES: FileKeeper = {
  store: (file, blockId, opts) => storeFileBytes(file, { blockId }, opts),
  record: (stored) => insertAttachmentRow(stored),
  discard: discardStoredBytes,
  tidies: false,
};

const key = new PluginKey<FileKeeper>("fileKeeper");

/** Gives one editor its own keeper: a locked note encrypts its files. */
export const keepFilesWith = (keeper: FileKeeper) =>
  Extension.create({
    name: "fileKeeper",
    addProseMirrorPlugins: () => [new Plugin<FileKeeper>({ key, state: { init: () => keeper, apply: (_, current) => current } })],
  });

export const fileKeeperOf = (state: EditorState): FileKeeper => key.getState(state) ?? PLAIN_FILES;
