/// <reference types="vitest/globals" />

/** A zip of a vault has to give the same files a folder pick does: on some phones it is the only way in. */

import { relativePathOf } from "@/lib/notes/import/asset-index";
import { unzipVault } from "@/lib/notes/import/unzip";

const { deflateRawSync } = process.getBuiltinModule("node:zlib");

/** A zip made by hand, each file packed unless `stored`. */
function zipOf(files: Record<string, string>, { stored = false, flags = 0x800 } = {}): Blob {
  const parts: Uint8Array[] = [];
  const list: Uint8Array[] = [];
  let at = 0;
  const encode = (text: string) => new TextEncoder().encode(text);
  for (const [name, text] of Object.entries(files)) {
    const path = encode(name);
    const data = stored ? encode(text) : new Uint8Array(deflateRawSync(encode(text)));
    // An extra field here only, as macOS writes it.
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(26, path.length, true);
    head.setUint16(28, 4, true);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(8, flags, true);
    entry.setUint16(10, stored ? 0 : 8, true);
    // 14:05:30 on 27 December 2022.
    entry.setUint16(12, (14 << 11) | (5 << 5) | 15, true);
    entry.setUint16(14, (42 << 9) | (12 << 5) | 27, true);
    entry.setUint32(20, data.length, true);
    entry.setUint16(28, path.length, true);
    entry.setUint32(42, at, true);
    parts.push(new Uint8Array(head.buffer), path, new Uint8Array(4), data);
    list.push(new Uint8Array(entry.buffer), path);
    at += 34 + path.length + data.length;
  }
  const size = list.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, at, true);
  return new Blob([...parts, ...list, new Uint8Array(end.buffer)] as BlobPart[]);
}

it("opens packed and plain files, with names in any script", async () => {
  for (const stored of [false, true]) {
    const files = await unzipVault(zipOf({ "Vault/pages/Émile.md": "- été", "Vault/journals/2026_12_30.md": "- hi" }, { stored }));
    expect(files.map(relativePathOf)).toEqual(["pages/Émile.md", "journals/2026_12_30.md"]);
    expect(await files[0].text()).toBe("- été");
    expect(files[0].lastModified).toBe(new Date(2022, 11, 27, 14, 5, 30).getTime());
  }
});

it("reads the same paths when the folder's insides were zipped, or Windows wrote them", async () => {
  expect((await unzipVault(zipOf({ "pages/A.md": "- a", "assets/x.png": "x" }))).map(relativePathOf)).toEqual(["pages/A.md", "assets/x.png"]);
  expect((await unzipVault(zipOf({ "Vault\\pages\\A.md": "- a" }))).map(relativePathOf)).toEqual(["pages/A.md"]);
  // One folder and nothing else is still Logseq's own.
  expect((await unzipVault(zipOf({ "pages/A.md": "- a" }))).map(relativePathOf)).toEqual(["pages/A.md"]);
});

it("leaves out what an import can't use", async () => {
  const files = await unzipVault(zipOf({ "V/pages/A.md": "- a", "V/.git/x.md": "", "__MACOSX/V/pages/._A.md": "", "V/logseq/bak/A.md": "", "V/assets/film.mp4": "", "V/logseq/config.edn": "{}" }));
  expect(files.map(relativePathOf)).toEqual(["pages/A.md", "logseq/config.edn"]);
});

it("says what is wrong with a zip it can't open", async () => {
  await expect(unzipVault(new Blob(["not a zip"]))).rejects.toThrow("isn't a zip");
  await expect(unzipVault(zipOf({ "a.md": "x" }, { flags: 1 }))).rejects.toThrow("password");
});
