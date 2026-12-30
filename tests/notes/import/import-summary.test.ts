/// <reference types="vitest/globals" />

/** What the import says before it starts. Wrong here is a promise it doesn't keep. */

import { linesFor, totalsOf, worthKnowing } from "@/lib/notes/import/import-summary";
import type { ScannedFile } from "@/lib/notes/import/scan-import";

const file = (over: Partial<ScannedFile> = {}) =>
  ({ path: "pages/A.md", title: "A", day: null, status: "ready", notes: [], tasks: 0, remoteImages: 0, localImages: 0, missingImages: 0, banner: null, ...over }) as ScannedFile;

it("adds up what is chosen", () => {
  expect(totalsOf([file({ tasks: 2, localImages: 1, banner: "local" }), file({ day: "2026-12-30", tasks: 1, remoteImages: 3 })])).toEqual({ notes: 1, days: 1, tasks: 3, pictures: 2, webPictures: 3 });
});

it("has nothing to say about a plain vault", () => {
  expect(worthKnowing([file()], [file()], new Map(), true)).toEqual([]);
});

it("points at the whole folder when no pictures came along", () => {
  const files = [file({ missingImages: 2 })];
  expect(worthKnowing(files, files, new Map(), false)).toEqual(["2 pictures aren't in what you chose. Bring the whole Logseq folder to get them"]);
  expect(worthKnowing(files, files, new Map(), true)).toEqual(["2 pictures aren't in what you chose"]);
});

it("names one renamed note and counts several", () => {
  const one = { title: "A (2)", renamedFrom: "A" };
  expect(worthKnowing([], [], new Map([["a", one]]), true)[0]).toContain("“A (2)”");
  expect(worthKnowing([], [], new Map([["a", one], ["b", one]]), true)[0]).toContain("2 notes share a name");
});

it("stops saying a file stays out once it is chosen", () => {
  const again = file({ status: "already" });
  expect(worthKnowing([again], [], new Map(), true)).toEqual(["1 file was imported before, so it stays out"]);
  expect(worthKnowing([again], [again], new Map(), true)).toEqual([]);
});

it("says under a file what won't be the same", () => {
  expect(linesFor(file({ notes: [{ kind: "query", count: 2 }], banner: "missing" }), undefined)).toEqual(["1 picture isn't in what you chose", "2 live searches stay as text"]);
  expect(linesFor(file({ status: "org" }), undefined)).toEqual(["An Org file, which Dash can't read"]);
});
