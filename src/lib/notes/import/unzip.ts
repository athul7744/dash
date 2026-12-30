/**
 * Opens a zip of a vault into the files a folder pick would have given.
 *
 * Some phones can't hand over a folder, so a zip is how a whole vault gets to a
 * phone. The browser unpacks the data itself (`DecompressionStream`); all that is
 * left is reading the zip's list of contents, at its end.
 */

const END = 0x06054b50;
const ENTRY = 0x02014b50;
/** What an import can use. Anything else would be unpacked for nothing. */
const WANTED = /\.(?:md|markdown|org|edn|png|jpe?g|gif|webp|avif|svg|bmp|heic|heif)$/i;
const SKIPPED = /(?:^|\/)(?:\.|__MACOSX\/|logseq\/(?:bak|version-files)\/)/;
const MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  svg: "image/svg+xml",
  bmp: "image/bmp",
  heic: "image/heic",
  heif: "image/heif",
};

export const isZip = (file: File) => /\.zip$/i.test(file.name) || /^application\/(?:x-)?zip/.test(file.type);

const viewOf = async (blob: Blob) => new DataView(await blob.arrayBuffer());

export async function unzipVault(zip: Blob, onProgress?: (done: number, total: number) => void): Promise<File[]> {
  // The end record is 22 bytes and a comment of at most 64 KB.
  const tailAt = Math.max(0, zip.size - 65_557);
  const tail = await viewOf(zip.slice(tailAt));
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== END) end -= 1;
  if (end < 0) throw new Error("That file isn't a zip, or it didn't finish downloading.");

  const count = tail.getUint16(end + 10, true);
  const listAt = tail.getUint32(end + 16, true);
  if (count === 0xffff || listAt === 0xffffffff) throw new Error("That zip is too big to open. Zip the folder without its largest files.");
  const list = await viewOf(zip.slice(listAt, listAt + tail.getUint32(end + 12, true)));

  const wanted: Array<{ path: string; at: number; size: number; method: number; changed: number }> = [];
  for (let i = 0, at = 0; i < count && at + 46 <= list.byteLength && list.getUint32(at, true) === ENTRY; i += 1) {
    const nameLength = list.getUint16(at + 28, true);
    const path = nameFrom(new Uint8Array(list.buffer, at + 46, nameLength)).replace(/\\/g, "/");
    if (list.getUint16(at + 8, true) & 1) throw new Error("That zip has a password. Make one without.");
    if (WANTED.test(path) && !SKIPPED.test(path)) {
      const time = list.getUint16(at + 12, true);
      const date = list.getUint16(at + 14, true);
      wanted.push({
        path,
        at: list.getUint32(at + 42, true),
        size: list.getUint32(at + 20, true),
        method: list.getUint16(at + 10, true),
        // Packed into bits, in the clock time of whoever made the zip. Some tools leave it out.
        changed: date ? new Date(1980 + (date >> 9), ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2).getTime() : Date.now(),
      });
    }
    at += 46 + nameLength + list.getUint16(at + 30, true) + list.getUint16(at + 32, true);
  }

  // A folder pick puts the folder's name first. A zip has it only when the folder itself was zipped.
  const root = wanted[0]?.path.split("/")[0];
  const hasRoot = !/^(?:pages|journals|assets|logseq)$/i.test(root ?? "") && wanted.every(({ path }) => path.startsWith(`${root}/`));

  const files: File[] = [];
  for (const [index, { path, at, size, method, changed }] of wanted.entries()) {
    // Name and extra field again, which can be longer here than in the list.
    const head = await viewOf(zip.slice(at, at + 30));
    const from = at + 30 + head.getUint16(26, true) + head.getUint16(28, true);
    const packed = zip.slice(from, from + size);
    if (method !== 0 && method !== 8) throw new Error("That zip is packed in a way Dash can't open. Make it again as a plain zip.");
    const data = method === 0 ? packed : await new Response(packed.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob();
    const name = path.split("/").pop() ?? path;
    const file = new File([data], name, { type: MIME[name.split(".").pop()!.toLowerCase()] ?? "", lastModified: changed });
    Object.defineProperty(file, "webkitRelativePath", { value: hasRoot ? path : `Vault/${path}` });
    files.push(file);
    onProgress?.(index + 1, wanted.length);
  }
  return files;
}

/** Names are UTF-8 in anything made lately, and an old code page otherwise. */
function nameFrom(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
