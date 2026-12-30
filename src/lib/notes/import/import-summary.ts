/** What an import says about a vault, in plain words. */

import type { LogseqNoteKind } from "./logseq-normalize";
import type { ScannedFile } from "./scan-import";
import type { PlannedTitle } from "./title-allocator";

export const counted = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export interface VaultTotals {
  notes: number;
  days: number;
  tasks: number;
  /** Pictures in the folder, banners with them. */
  pictures: number;
  webPictures: number;
}

export function totalsOf(files: readonly ScannedFile[]): VaultTotals {
  const totals: VaultTotals = { notes: 0, days: 0, tasks: 0, pictures: 0, webPictures: 0 };
  for (const file of files) {
    if (file.day) totals.days += 1;
    else totals.notes += 1;
    totals.tasks += file.tasks;
    totals.pictures += file.localImages + (file.banner === "local" ? 1 : 0);
    totals.webPictures += file.remoteImages + (file.banner === "remote" ? 1 : 0);
  }
  return totals;
}

const STAYS_TEXT: Record<Exclude<LogseqNoteKind, "file">, [string, string]> = {
  query: ["live search stays as text", "live searches stay as text"],
  macro: ["plugin command stays as text", "plugin commands stay as text"],
  blockRef: ["link points to a line that isn't here", "links point to lines that aren't here"],
};

/** What won't look as it did in Logseq, for one file or for all of them together. */
export function problemsIn(files: readonly ScannedFile[]): string[] {
  const counts = new Map<LogseqNoteKind, number>();
  let missing = 0;
  for (const file of files) {
    for (const { kind, count } of file.notes) counts.set(kind, (counts.get(kind) ?? 0) + count);
    missing += file.missingImages + (file.banner === "missing" ? 1 : 0);
  }
  const attached = counts.get("file") ?? 0;
  return [
    ...(missing > 0 ? [`${counted(missing, "picture isn't", "pictures aren't")} in what you chose`] : []),
    ...(attached > 0 ? [`${counted(attached, "attached file stays", "attached files stay")} behind, like a PDF or a video. Only the name comes in`] : []),
    ...(Object.keys(STAYS_TEXT) as Array<keyof typeof STAYS_TEXT>).flatMap((kind) => {
      const count = counts.get(kind) ?? 0;
      return count > 0 ? [counted(count, ...STAYS_TEXT[kind])] : [];
    }),
  ];
}

/** Why a file isn't chosen, or null when nothing keeps it out. */
export function reasonLeftOut(file: ScannedFile): string | null {
  switch (file.status) {
    case "already":
      return "Imported before. Choose it to bring in a second copy.";
    case "empty":
      return "Nothing in it";
    case "org":
      return "An Org file, which Dash can't read";
    case "failed":
      return "Couldn't be read";
    default:
      return null;
  }
}

/** The lines under a file in the list. */
export function linesFor(file: ScannedFile, planned: PlannedTitle | undefined): string[] {
  const reason = reasonLeftOut(file);
  return [
    ...(reason ? [reason] : []),
    ...(planned?.renamedFrom ? [`Another note is called “${planned.renamedFrom}”, so this one gets a number`] : []),
    ...problemsIn([file]),
  ];
}

/** What to know before the import, over the whole vault. */
export function worthKnowing(files: readonly ScannedFile[], chosen: readonly ScannedFile[], planned: ReadonlyMap<string, PlannedTitle>, hasAssets: boolean): string[] {
  const with_ = (status: ScannedFile["status"]) => files.filter((file) => file.status === status && !chosen.includes(file)).length;
  const renamed = [...planned.values()].filter((plan) => plan.renamedFrom);
  const already = with_("already");
  const org = with_("org");
  const failed = with_("failed");
  const problems = problemsIn(chosen);
  return [
    ...(already > 0 ? [`${counted(already, "file was", "files were")} imported before, so ${already === 1 ? "it stays" : "they stay"} out`] : []),
    ...(org > 0 ? [`${counted(org, "file is", "files are")} in Org format, which Dash can't read`] : []),
    ...(failed > 0 ? [`${counted(failed, "file")} couldn't be read`] : []),
    ...(renamed.length === 1
      ? [`A note called “${renamed[0].renamedFrom}” is taken, so this one becomes “${renamed[0].title}”`]
      : renamed.length > 1
        ? [`${counted(renamed.length, "note")} share a name with another, so they get a number`]
        : []),
    ...(!hasAssets && problems[0]?.includes("picture") ? [`${problems.shift()}. Bring the whole Logseq folder to get them`] : []),
    ...problems,
  ];
}
