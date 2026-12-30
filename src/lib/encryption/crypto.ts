/** The encryption itself, all by the browser's own WebCrypto. Knows nothing of passwords or tables. */

/** The format of what is written now. A row with a higher one was made by a newer Dash. */
export const FORMAT_VERSION = 1;

const NONCE_BYTES = 12;
const TAG_BYTES = 16;

/** Wrong key, changed data, or data that belongs somewhere else. AES-GCM can't say which. */
export class DecryptError extends Error {}

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  // In pieces: one call takes only so many arguments.
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export const fromBase64 = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

export const newKey = (): Promise<CryptoKey> => crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);

export const exportKey = async (key: CryptoKey) => new Uint8Array(await crypto.subtle.exportKey("raw", key));

export const importKey = (raw: Uint8Array): Promise<CryptoKey> =>
  crypto.subtle.importKey("raw", raw as BufferSource, "AES-GCM", true, ["encrypt", "decrypt"]);

const algorithm = (nonce: Uint8Array, binding: string) => ({
  name: "AES-GCM",
  iv: nonce as BufferSource,
  additionalData: new TextEncoder().encode(binding),
  tagLength: TAG_BYTES * 8,
});

/** Encrypt `plain`. It opens again only with the same `binding`, which isn't stored. */
export async function sealBytes(key: CryptoKey, plain: Uint8Array, binding: string) {
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt(algorithm(nonce, binding), key, plain as BufferSource));
  const sealed = new Uint8Array(NONCE_BYTES + encrypted.length);
  sealed.set(nonce);
  sealed.set(encrypted, NONCE_BYTES);
  return sealed;
}

export async function openBytes(key: CryptoKey, sealed: Uint8Array, binding: string) {
  if (sealed.length < NONCE_BYTES + TAG_BYTES) throw new DecryptError("The data is too short");
  try {
    const nonce = sealed.subarray(0, NONCE_BYTES);
    return new Uint8Array(await crypto.subtle.decrypt(algorithm(nonce, binding), key, sealed.subarray(NONCE_BYTES) as BufferSource));
  } catch {
    throw new DecryptError("Couldn't decrypt the data");
  }
}

/**
 * Ties data to its item, so a row copied onto another item won't open. Leaves out
 * the user id, which changes when a device joins an account.
 */
export const itemBinding = (itemType: string, itemId: string) => JSON.stringify(["item", FORMAT_VERSION, itemType, itemId]);
