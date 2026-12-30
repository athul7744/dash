"use client";

/**
 * Bringing a Logseq vault into Dash: choose it, see what will come in, import.
 *
 * Everything has an answer before it is asked, so choosing the vault and pressing
 * Import is enough. The choices for single files, tags and properties are one tap
 * further in (`ImportMappingRows.tsx`).
 */

import { useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronRight, FileText, Image as ImageIcon, Info, ListChecks, SlidersHorizontal, Tag, Undo2, type LucideIcon } from "lucide-react";

import { FileList, PropertyList, TagList } from "@/components/notes/page/ImportMappingRows";
import { ROW, ROW_ACTION, RowText, Rows } from "@/components/settings/rows";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Switch } from "@/components/ui/switch";
import { counted, totalsOf, worthKnowing } from "@/lib/notes/import/import-summary";
import { isInternalKey, titleFromProperties } from "@/lib/notes/import/page-properties";
import { pickVaultFiles, type VaultPick } from "@/lib/notes/import/pick-markdown-files";
import { buildPropertyCensus, type ExistingDefinition, type PropertyAction } from "@/lib/notes/import/property-mapping";
import { folderNameOf, importedNoteId, runMarkdownImport, type ExistingPage, type ImportResult } from "@/lib/notes/import/run-import";
import { scanVaultFiles, type VaultScan } from "@/lib/notes/import/scan-import";
import { buildTagCensus, tagActionKind, tagNameFor, type ExistingTag, type TagDecision } from "@/lib/notes/import/tag-mapping";
import { planTitles } from "@/lib/notes/import/title-allocator";
import { undoImportBatch } from "@/lib/notes/import/undo-import";
import { isZip, unzipVault } from "@/lib/notes/import/unzip";
import { ensurePropertyDefinitions } from "@/lib/notes/properties";
import { db } from "@/lib/powersync/db";
import { getCurrentUserId } from "@/lib/shared/auth";
import { logger } from "@/lib/shared/logger";
import { ensureTagIdsByName } from "@/lib/tasks/tags";

/** What Dash holds already, read once: a live query would run again for every note written. */
interface Here {
  pages: ExistingPage[];
  definitions: ExistingDefinition[];
  tags: ExistingTag[];
}

type Step =
  | { name: "pick"; error?: string }
  | { name: "reading"; doing: string; done: number; total: number }
  | { name: "summary"; error?: string }
  | { name: "files"; show: "notes" | "days" | "problems" }
  | { name: "tags" }
  | { name: "properties" }
  | { name: "writing"; done: number; total: number; stopping?: boolean }
  | { name: "done"; result: ImportResult }
  | { name: "undoing" }
  | { name: "undone"; notes: number; days: number };

/** The first few names of a list, and how many more. */
const someOf = (names: string[]) => names.slice(0, 3).join(", ") + (names.length > 3 ? ` and ${names.length - 3} more` : "");

async function readHere(): Promise<Here> {
  const [pages, definitions, tags] = await Promise.all([
    // From the Trash only the id: after an undo, the same vault comes in again under the same names.
    db.getAll<{ id: string; title: string | null; importedFrom: string | null }>(
      `SELECT id, CASE WHEN deleted_at IS NULL AND json_extract(properties, '$.kind') IS NULL THEN title END AS title,
              CASE WHEN deleted_at IS NULL THEN json_extract(properties, '$.importedFrom') END AS importedFrom
       FROM pages`,
    ),
    db.getAll<ExistingDefinition>("SELECT id, name, type FROM property_definitions WHERE name IS NOT NULL ORDER BY name"),
    db.getAll<ExistingTag>("SELECT id, name FROM tags WHERE name IS NOT NULL ORDER BY name"),
  ]);
  return {
    pages: pages.map((page) => ({ id: page.id, title: page.title ?? "", importedFrom: page.importedFrom ?? undefined })),
    definitions,
    tags,
  };
}

export function ImportLogseqDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ name: "pick" });
  const [here, setHere] = useState<Here>({ pages: [], definitions: [], tags: [] });
  const [scan, setScan] = useState<VaultScan | null>(null);
  const [source, setSource] = useState("");
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());
  const [actions, setActions] = useState<ReadonlyMap<string, PropertyAction>>(new Map());
  const [decisions, setDecisions] = useState<ReadonlyMap<string, TagDecision>>(new Map());
  const [tagFolders, setTagFolders] = useState(false);
  const [keepWebPictures, setKeepWebPictures] = useState(true);
  const stop = useRef<AbortController | null>(null);

  const chosen = useMemo(() => scan?.files.filter((file) => selection.has(file.path)) ?? [], [scan, selection]);
  const notes = useMemo(() => chosen.filter((file) => !file.day), [chosen]);
  const planned = useMemo(() => planTitles(notes, here.pages.map((page) => page.title)), [notes, here]);
  const properties = useMemo(() => buildPropertyCensus(notes, here.definitions).filter((entry) => !isInternalKey(entry.keyId)), [notes, here]);
  const tags = useMemo(
    () =>
      buildTagCensus(
        notes.map((file) => ({ tagValues: file.properties.filter(({ key }) => /^tags?$/i.test(key.trim())).map(({ value }) => value), hashtags: file.hashtags })),
        here.tags,
        [...here.pages.map((page) => page.title), ...notes.flatMap((file) => [file.title, titleFromProperties(file.properties) ?? ""])],
      ),
    [notes, here],
  );
  // `tags::` has a list of its own.
  const listed = useMemo(() => properties.filter(({ suggested }) => suggested.kind !== "builtin" || suggested.field !== "tags"), [properties]);
  const folders = useMemo(() => [...new Set(notes.flatMap((file) => folderNameOf(file.path) ?? []))], [notes]);

  const pick = async (kind: VaultPick) => {
    const picked = await pickVaultFiles(kind);
    if (!picked) return;
    const zip = picked.find(isZip);
    const path = (picked[0] as (File & { webkitRelativePath?: string }) | undefined)?.webkitRelativePath;
    const from = zip?.name ?? (path?.includes("/") ? path.split("/")[0] : "");
    try {
      setStep({ name: "reading", doing: zip ? "Opening the zip" : "Reading", done: 0, total: 0 });
      const files = zip ? await unzipVault(zip, (done, total) => setStep({ name: "reading", doing: "Opening the zip", done, total })) : picked;
      const found = await readHere();
      const imported = new Set(found.pages.flatMap((page) => page.importedFrom ?? []));
      const userId = await getCurrentUserId();
      const titled = new Set(found.pages.filter((page) => page.title).map((page) => page.id));
      const scanned = await scanVaultFiles(files, { alreadyImported: imported, isHere: (path) => titled.has(importedNoteId(userId, path)) }, (done, total) => setStep({ name: "reading", doing: "Reading", done, total }));
      if (scanned.files.length === 0) {
        setStep({
          name: "pick",
          error: `There are no Logseq notes in ${from ? `“${from}”` : "what you chose"}. ${kind === "files" ? "They end in .md." : `${kind === "zip" ? "Zip" : "Choose"} the folder that holds pages and journals.`}`,
        });
        return;
      }
      setHere(found);
      setScan(scanned);
      setSource(from);
      setSelection(new Set(scanned.files.filter((file) => file.selected).map((file) => file.path)));
      setActions(new Map());
      setDecisions(new Map());
      setStep({ name: "summary" });
    } catch (error) {
      logger.error("Reading the vault failed:", error);
      setStep({ name: "pick", error: error instanceof Error && error.message ? error.message : "That couldn't be read." });
    }
  };

  const run = async () => {
    if (!scan) return;
    const stopper = new AbortController();
    stop.current = stopper;
    setStep({ name: "writing", done: 0, total: chosen.length });
    try {
      const propertyActions = new Map(properties.map((entry) => [entry.keyId, actions.get(entry.keyId) ?? entry.suggested]));
      const definitionIds = await ensurePropertyDefinitions(
        [...propertyActions.values()].flatMap((action) => (action.kind === "create" ? [{ name: action.name, type: action.type, config: { options: action.options } }] : [])),
      );
      const tagDecisions = new Map(tags.map((entry) => [entry.valueId, decisions.get(entry.valueId) ?? entry.suggested]));
      const tagIds = await ensureTagIdsByName([
        ...[...tagDecisions.values()].flatMap((decision) => (decision.tag && "createName" in decision.tag ? [decision.tag.createName] : [])),
        ...(tagFolders ? folders.map(tagNameFor) : []),
      ]);
      const result = await runMarkdownImport(
        chosen,
        scan,
        { properties: propertyActions, definitionIds, tags: tagDecisions, tagIds, tagFolders, downloadRemoteImages: keepWebPictures },
        {
          existingPages: here.pages,
          signal: stopper.signal,
          onProgress: (done, total) => setStep({ name: "writing", done, total, stopping: stopper.signal.aborted }),
        },
      );
      setStep({ name: "done", result });
    } catch (error) {
      logger.error("The import failed:", error);
      setStep({ name: "summary", error: "The import couldn't start, and nothing was added. Try again." });
    }
  };

  const undo = async (batchId: string) => {
    setStep({ name: "undoing" });
    try {
      setStep({ name: "undone", ...(await undoImportBatch(batchId)) });
    } catch (error) {
      logger.error("Undoing the import failed:", error);
      setStep({ name: "pick", error: "The undo didn't work, so everything is still there. Try Undo last import in Settings." });
    }
  };

  const back = <Button onClick={() => setStep({ name: "summary" })}>Done</Button>;

  const screen = (): ReactNode => {
    switch (step.name) {
      case "pick": {
        return (
          <Screen
            title="Import from Logseq"
            about="Notes, journal, tasks, pictures, tags and links come into Dash. Logseq keeps its own copy, and you can undo it."
            footer={
              <>
                <Button variant="ghost" onClick={() => void pick("zip")}>
                  Choose a zip
                </Button>
                <Button variant="ghost" onClick={() => void pick("files")}>
                  Choose single files
                </Button>
                <Button onClick={() => void pick("folder")}>Choose folder</Button>
              </>
            }
          >
            {step.error ? <Notice alert lines={[step.error]} /> : null}
            <p className="rounded-[18px] border border-border bg-card px-4 py-3.5 text-[15px] leading-relaxed sm:text-sm">
              Choose your Logseq folder, the one that holds pages, journals and assets. If your phone can&apos;t hand over a folder, compress it first and choose the zip. Single files come in without their pictures.
            </p>
          </Screen>
        );
      }

      case "reading":
        return (
          <Screen title="Import from Logseq" about="Nothing is added yet.">
            <Progress label={step.doing} done={step.done} total={step.total} />
          </Screen>
        );

      case "summary": {
        if (!scan) return null;
        const totals = totalsOf(chosen);
        const found = { notes: scan.files.filter((file) => !file.day).length, days: scan.files.filter((file) => file.day).length };
        const tagged = tags.filter((entry) => tagActionKind(decisions.get(entry.valueId) ?? entry.suggested) !== "ignore");
        const kept = listed.filter((entry) => (actions.get(entry.keyId) ?? entry.suggested).kind !== "ignore");
        const lines = worthKnowing(scan.files, chosen, planned, [...scan.assets.byPath.keys()].some((path) => /(?:^|\/)assets\//.test(path)));
        const nothing = chosen.length === 0;
        return (
          <Screen
            title={nothing ? "Nothing to import" : "Ready to import"}
            about={nothing ? (scan.files.every((file) => file.status !== "ready") ? "There is nothing new here." : "No files are chosen.") : `${source ? `From “${source}”. ` : ""}Nothing is added until you press Import.`}
            footer={
              <>
                <Button variant="ghost" onClick={() => setStep({ name: "pick" })}>
                  Back
                </Button>
                <Button disabled={nothing} onClick={() => void run()}>
                  Import
                </Button>
              </>
            }
          >
            {step.error ? <Notice alert lines={[step.error]} /> : null}
            <Rows>
              {found.notes > 0 ? (
                <Choice icon={FileText} label="Notes" count={totals.notes} hint={totals.notes < found.notes ? `of ${found.notes.toLocaleString()} files` : undefined} onClick={() => setStep({ name: "files", show: "notes" })} />
              ) : null}
              {found.days > 0 ? (
                <Choice icon={CalendarDays} label="Journal days" count={totals.days} hint="Go into the same days of your journal" onClick={() => setStep({ name: "files", show: "days" })} />
              ) : null}
              {tags.length > 0 ? <Choice icon={Tag} label="Tags" count={tagged.length} hint={someOf(tagged.map((entry) => entry.label))} onClick={() => setStep({ name: "tags" })} /> : null}
              {listed.length > 0 ? (
                <Choice icon={SlidersHorizontal} label="Properties" count={kept.length} hint={someOf(kept.map((entry) => entry.label))} onClick={() => setStep({ name: "properties" })} />
              ) : null}
              {totals.tasks > 0 ? <Fact icon={ListChecks} label="Tasks" count={totals.tasks} hint="Stay in their notes, as checkboxes" /> : null}
              {totals.pictures > 0 ? <Fact icon={ImageIcon} label="Pictures" count={totals.pictures} /> : null}
              {totals.webPictures > 0 ? (
                <label className={ROW}>
                  <RowText icon={ImageIcon} label="Save web pictures" hint={`Keeps a copy of ${counted(totals.webPictures, "picture")}, to see offline. Takes longer`} />
                  <Switch checked={keepWebPictures} onCheckedChange={setKeepWebPictures} />
                </label>
              ) : null}
            </Rows>
            {lines.length > 0 ? <Notice title="Worth knowing" lines={lines} action={<Button variant="outline" onClick={() => setStep({ name: "files", show: "problems" })}>See which</Button>} /> : null}
          </Screen>
        );
      }

      case "files": {
        if (!scan) return null;
        const { show } = step;
        const files = show === "problems" ? scan.files : scan.files.filter((file) => Boolean(file.day) === (show === "days"));
        return (
          <Screen title={show === "days" ? "Journal days" : show === "notes" ? "Notes" : "Worth a look"} about={show === "problems" ? "What won't be as it was in Logseq, and why." : `${counted(files.filter((file) => selection.has(file.path)).length, "file")} chosen.`} footer={back}>
            <FileList files={files} planned={planned} selection={selection} onlyProblems={show === "problems"} onChange={setSelection} />
          </Screen>
        );
      }

      case "tags":
        return (
          <Screen title="Tags" about="What each Logseq tag becomes. A #tag in just one note stays a word in its text." footer={back}>
            {folders.length > 0 ? (
              <Rows>
                <label className={ROW}>
                  <RowText icon={Tag} label="Tag notes by folder" hint={someOf(folders)} />
                  <Switch checked={tagFolders} onCheckedChange={setTagFolders} />
                </label>
              </Rows>
            ) : null}
            <TagList
              entries={tags}
              decisionFor={(entry) => decisions.get(entry.valueId) ?? entry.suggested}
              tags={here.tags}
              onChange={(entry, decision) => setDecisions((current) => new Map(current).set(entry.valueId, decision))}
            />
          </Screen>
        );

      case "properties":
        return (
          <Screen title="Properties" about="Where each one goes. Those on fewer than three notes are written in the text." footer={back}>
            <PropertyList
              entries={listed}
              actionFor={(entry) => actions.get(entry.keyId) ?? entry.suggested}
              definitions={here.definitions}
              onChange={(entry, action) => setActions((current) => new Map(current).set(entry.keyId, action))}
            />
          </Screen>
        );

      case "writing":
        return (
          <Screen
            title="Importing"
            about="Keep Dash open until it is done."
            footer={
              <Button
                variant="outline"
                disabled={step.stopping}
                onClick={() => {
                  stop.current?.abort();
                  setStep({ ...step, stopping: true });
                }}
              >
                {step.stopping ? "Stopping…" : "Stop"}
              </Button>
            }
          >
            <Progress label="Adding" done={step.done} total={step.total} />
          </Screen>
        );

      case "done": {
        const { result } = step;
        const added = result.pageIds.length + result.days;
        const lines = [
          ...(result.left > 0 ? [`You stopped it with ${counted(result.left, "file")} to go. Import the same folder again to bring in the rest`] : []),
          ...(result.missingImages > 0 ? [`${counted(result.missingImages, "picture")} couldn't come in. “Missing picture” marks each place`] : []),
          ...result.failures.map(({ path }) => `“${path.split("/").pop()}” couldn't be saved`),
        ];
        return (
          <Screen
            title={added === 0 ? "Nothing came in" : result.left > 0 ? "Partly imported" : "Import done"}
            about={added === 0 ? "Dash is as it was." : "If it isn't what you hoped for, undo it here, or later in Settings."}
            footer={
              <>
                {added > 0 ? (
                  <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => void undo(result.batchId)}>
                    <Undo2 aria-hidden />
                    Undo import
                  </Button>
                ) : null}
                <Button
                  onClick={() => {
                    onOpenChange(false);
                    if (result.pageIds.length > 0) router.push("/notes");
                  }}
                >
                  {result.pageIds.length > 0 ? "Open notes" : "Done"}
                </Button>
              </>
            }
          >
            {added > 0 ? (
              <Rows>
                {result.pageIds.length > 0 ? <Fact icon={FileText} label="Notes" count={result.pageIds.length} /> : null}
                {result.days > 0 ? <Fact icon={CalendarDays} label="Journal days" count={result.days} /> : null}
                {result.images > 0 ? <Fact icon={ImageIcon} label="Pictures" count={result.images} /> : null}
              </Rows>
            ) : null}
            {lines.length > 0 ? <Notice title="What didn't come in" lines={lines} /> : null}
          </Screen>
        );
      }

      case "undoing":
        return (
          <Screen title="Undoing the import" about="Keep Dash open until it is done.">
            <Progress label="Taking it back" done={0} total={0} />
          </Screen>
        );

      case "undone":
        return (
          <Screen
            title="Import undone"
            about={[
              step.notes > 0 ? `${counted(step.notes, "note")} went to the Trash, where you can bring any of them back.` : "",
              step.days > 0 ? `What it added to ${counted(step.days, "journal day")} is gone. Lines you changed since stay.` : "",
            ]
              .filter(Boolean)
              .join(" ")}
            footer={<Button onClick={() => onOpenChange(false)}>Done</Button>}
          />
        );
    }
  };

  // Closing halfway would leave an import with nobody to stop it or see how it went.
  const busy = step.name === "writing" || step.name === "undoing";
  const inside = step.name === "files" || step.name === "tags" || step.name === "properties";
  const dismiss = () => {
    // From a list, the back button goes back to the summary, as Done does.
    if (inside) setStep({ name: "summary" });
    else if (!busy) onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && dismiss()}>
      <DialogContent
        data-app="notes"
        showCloseButton={!busy && !inside}
        // Only the middle scrolls, so the title and the buttons stay in reach.
        className="flex flex-col max-sm:overflow-hidden sm:max-h-[min(85dvh,46rem)] sm:max-w-lg"
      >
        {screen()}
      </DialogContent>
    </Dialog>
  );
}

/** One step: what it is, what it holds, and its buttons, which never scroll away. */
function Screen({ title, about, footer, children }: { title: string; about: string; footer?: ReactNode; children?: ReactNode }) {
  return (
    <>
      <div className="space-y-2">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{about}</DialogDescription>
      </div>
      {children ? <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-1 pb-1 *:shrink-0">{children}</div> : null}
      {footer ? <DialogFooter>{footer}</DialogFooter> : null}
    </>
  );
}

const Count = ({ children }: { children: number }) => <span className="font-heading text-[17px] font-bold tabular-nums">{children.toLocaleString()}</span>;

function Choice({ icon, label, count, hint, onClick }: { icon: LucideIcon; label: string; count: number; hint?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={ROW_ACTION}>
      <RowText icon={icon} label={label} hint={hint} />
      <Count>{count}</Count>
      <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
}

function Fact({ icon, label, count, hint }: { icon: LucideIcon; label: string; count: number; hint?: string }) {
  return (
    <div className={ROW}>
      <RowText icon={icon} label={label} hint={hint} />
      <Count>{count}</Count>
    </div>
  );
}

function Notice({ title, lines, action, alert }: { title?: string; lines: string[]; action?: ReactNode; alert?: boolean }) {
  return (
    <div role={alert ? "alert" : undefined} className="flex gap-3 rounded-[18px] bg-muted px-4 py-3.5">
      <Info className="mt-0.5 size-[18px] shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
      <div className="min-w-0 flex-1 space-y-1.5 leading-snug">
        {title ? <p className="font-semibold">{title}</p> : null}
        {lines.map((line) => (
          <p key={line} className="break-words">
            {/[.]$/.test(line) ? line : `${line}.`}
          </p>
        ))}
        {action ? <div className="pt-1.5">{action}</div> : null}
      </div>
    </div>
  );
}

function Progress({ label, done, total }: { label: string; done: number; total: number }) {
  return (
    <div role="status" className="space-y-3 py-4">
      <p className="text-base sm:text-sm">
        {label}
        {total > 0 ? <span className="text-muted-foreground tabular-nums">{` ${done.toLocaleString()} of ${total.toLocaleString()}`}</span> : "…"}
      </p>
      <ProgressBar done={done} total={total} label={label} className="h-2" />
    </div>
  );
}
