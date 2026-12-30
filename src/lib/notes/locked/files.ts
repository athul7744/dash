import { itemBinding, openBytes, sealBytes } from "@/lib/encryption/crypto";
import { fileBytes } from "@/lib/storage/attachment-sync";
import { discardStoredBytes, SEALED_FILE_MIME, storeFileBytes, type AttachOptions, type StoredBytes } from "@/lib/storage/attachments";
import type { AttachmentRecord } from "@/lib/powersync/AppSchema";

import type { LockedFile } from "./content";

/** A key and the row that holds it. */
export interface NoteKey {
  id: string;
  key: CryptoKey;
}

export type PlainFile = Pick<AttachmentRecord, "id" | "file_path" | "file_name" | "mime_type" | "block_id">;

const binding = (fileId: string) => itemBinding("file", fileId);
const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

/** Keeps a file encrypted on this device. Its row, still to be written, belongs to the note and names nothing. */
export async function storeSealedFile(pageId: string, file: Blob, opts: AttachOptions, { id: keyId, key }: NoteKey, inline: boolean): Promise<{ stored: StoredBytes; file: LockedFile }> {
  const stored = await storeFileBytes(file, { pageId }, {
    ...opts,
    seal: async (id) => new Blob([(await sealBytes(key, await bytesOf(file), binding(id))) as BlobPart], { type: SEALED_FILE_MIME }),
  });
  const name = opts.fileName || (file instanceof File ? file.name : "file");
  return { stored, file: { id: stored.id, name, mimeType: opts.mimeType || file.type || SEALED_FILE_MIME, keyId, inline } };
}

export async function openSealedFile(file: LockedFile, keys: ReadonlyMap<string, CryptoKey>, sealed: Blob): Promise<Blob> {
  const key = keys.get(file.keyId);
  if (!key) throw new Error("No key for this file");
  return new Blob([(await openBytes(key, await bytesOf(sealed), binding(file.id))) as BlobPart], { type: file.mimeType });
}

/** Encrypts files that were stored as they are. Null for one whose bytes this device can't get. Keeps none if one fails. */
export async function sealPlainFiles(pageId: string, files: readonly PlainFile[], key: NoteKey): Promise<({ from: PlainFile; stored: StoredBytes; file: LockedFile } | null)[]> {
  const sealed: Awaited<ReturnType<typeof sealPlainFiles>> = [];
  try {
    for (const from of files) {
      const bytes = await fileBytes(from);
      if (!bytes) {
        sealed.push(null);
        continue;
      }
      const opts = { fileName: from.file_name ?? "file", mimeType: from.mime_type ?? bytes.type };
      sealed.push({ from, ...(await storeSealedFile(pageId, bytes, opts, key, from.block_id !== null)) });
    }
    return sealed;
  } catch (error) {
    await Promise.all(sealed.map((file) => file && discardStoredBytes(file.stored)));
    throw error;
  }
}
