/**
 * How to read stored files that are encrypted, while their owner is open.
 *
 * The bytes on disk and in Storage are useless alone. Whatever holds the key adds
 * an opener per file here and takes it out again when it closes, so everything that
 * shows a file goes on reading it through `resolveUrl`.
 */
export type FileOpener = (stored: Blob) => Promise<Blob>;

const openers = new Map<string, FileOpener>();

export function addFileOpener(id: string, open: FileOpener): void {
  openers.set(id, open);
}

export function removeFileOpener(id: string): void {
  openers.delete(id);
}

export function fileOpener(id: string): FileOpener | undefined {
  return openers.get(id);
}
