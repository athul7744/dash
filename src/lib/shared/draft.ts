/**
 * Text typed into a form that isn't saved yet, kept on this device so it is still there
 * if the app is ended meanwhile. Whoever closes the form clears it.
 *
 * In IndexedDB, which has it on disk at once. `localStorage` is written out seconds
 * later, and later still while someone types, so an ended app loses it.
 */
const STORE = "drafts";

const typed = new Map<string, string>();
let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  return (opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(STORE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

/** Storage that is full or off leaves the form as it was, without a safety copy. */
export async function readDraft(name: string): Promise<string> {
  const known = typed.get(name);
  if (known !== undefined) return known;
  try {
    const db = await open();
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE).objectStore(STORE).get(name);
      request.onsuccess = () => resolve(typeof request.result === "string" ? request.result : "");
      request.onerror = () => reject(request.error);
    });
  } catch {
    return "";
  }
}

export function writeDraft(name: string, text: string): void {
  typed.set(name, text);
  open()
    .then((db) => {
      const store = db.transaction(STORE, "readwrite").objectStore(STORE);
      if (text) store.put(text, name);
      else store.delete(name);
    })
    .catch(() => {});
}
