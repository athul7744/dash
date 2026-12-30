"use client";

/**
 * The lists behind an import's summary: which files come in, and what each tag and
 * property becomes. All of it has a sensible answer already, so these are for
 * someone who wants another.
 *
 * A closed select says its own label: base-ui shows the raw value otherwise.
 */

import { useMemo, useState } from "react";
import { Pencil, Search } from "lucide-react";

import { PROPERTY_TYPES, PROPERTY_TYPE_LABELS, type PropertyType } from "@/components/notes/page/types";
import { PILL, PILL_OFF, PILL_ON } from "@/components/ui/form-rows";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { counted, linesFor, reasonLeftOut } from "@/lib/notes/import/import-summary";
import type { BuiltinPropertyField } from "@/lib/notes/import/page-properties";
import type { ExistingDefinition, PropertyAction, PropertyCensusEntry } from "@/lib/notes/import/property-mapping";
import type { ScannedFile } from "@/lib/notes/import/scan-import";
import { tagActionKind, tagNameFor, type ExistingTag, type TagActionKind, type TagCensusEntry, type TagDecision } from "@/lib/notes/import/tag-mapping";
import type { PlannedTitle } from "@/lib/notes/import/title-allocator";
import { cn } from "@/lib/shared/utils";

/** Fewer than this can be read through faster than searched. */
const SEARCH_FROM = 12;
const LIST = "divide-y divide-border rounded-[18px] border border-border bg-card";

const dayLabel = (day: string) => new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });

// --- Files -------------------------------------------------------------------

export function FileList({
  files,
  planned,
  selection,
  onlyProblems,
  onChange,
}: {
  files: readonly ScannedFile[];
  planned: ReadonlyMap<string, PlannedTitle>;
  selection: ReadonlySet<string>;
  /** Start with just the files something is said about. */
  onlyProblems: boolean;
  onChange: (selection: Set<string>) => void;
}) {
  const [filtered, setFiltered] = useState(onlyProblems);
  const [query, setQuery] = useState("");

  const rows = useMemo(
    () =>
      files.map((file) => {
        const title = file.day ? dayLabel(file.day) : (planned.get(file.path)?.title ?? file.title);
        return { file, title, lines: linesFor(file, planned.get(file.path)), can: file.status === "ready" || file.status === "already" };
      }),
    [files, planned],
  );
  const wanted = query.trim().toLowerCase();
  const shown = rows.filter(
    ({ file, title, lines }) => (!filtered || (lines.length > 0 && file.status !== "empty")) && (!wanted || title.toLowerCase().includes(wanted) || file.path.toLowerCase().includes(wanted)),
  );
  const choosable = shown.filter(({ can, file }) => can && file.status === "ready");
  const all = choosable.length > 0 && choosable.every(({ file }) => selection.has(file.path));
  const hasProblems = rows.some(({ lines, file }) => lines.length > 0 && file.status !== "empty");

  const set = (paths: string[], on: boolean) => {
    const next = new Set(selection);
    for (const path of paths) if (on) next.add(path); else next.delete(path);
    onChange(next);
  };

  return (
    <div className="space-y-3">
      {rows.length >= SEARCH_FROM ? (
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Find a file" placeholder="Find" className="pl-11 max-sm:h-11 max-sm:pl-11" />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={choosable.length === 0} onClick={() => set(choosable.map(({ file }) => file.path), !all)} className={cn(PILL, PILL_OFF, "disabled:opacity-50")}>
          {all ? "Choose none" : "Choose all"}
        </button>
        {hasProblems ? (
          <button type="button" aria-pressed={filtered} onClick={() => setFiltered(!filtered)} className={cn(PILL, filtered ? PILL_ON : PILL_OFF)}>
            Worth a look
          </button>
        ) : null}
      </div>
      {shown.length === 0 ? (
        <p className="py-6 text-center text-muted-foreground">Nothing matches.</p>
      ) : (
        <ul className={cn(LIST, "overflow-hidden")}>
          {shown.map(({ file, title, lines, can }) => (
            // Hundreds of rows: those out of sight are not laid out.
            <li key={file.path} className="[contain-intrinsic-size:auto_56px] [content-visibility:auto]">
              <label className={cn("flex min-h-14 gap-3.5 px-4 py-3 sm:min-h-12", lines.length > 0 ? "items-start" : "items-center", can ? "cursor-pointer" : "opacity-70")}>
                <input
                  type="checkbox"
                  checked={selection.has(file.path)}
                  disabled={!can}
                  onChange={(event) => set([file.path], event.target.checked)}
                  className={cn("size-5 shrink-0 accent-app disabled:opacity-40", lines.length > 0 && "mt-0.5")}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-base leading-6 break-words sm:text-sm">{title}</span>
                  {lines.map((line) => (
                    <span key={line} className={cn("block text-[13px] leading-snug", reasonLeftOut(file) === line ? "text-muted-foreground" : "text-amber-700 dark:text-amber-400")}>
                      {line}
                    </span>
                  ))}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// --- Properties --------------------------------------------------------------

const BUILTIN_LABEL: Record<BuiltinPropertyField, string> = {
  title: "Note title",
  tags: "Tags",
  emoji: "Note icon",
  favorite: "Favorite",
  created: "Date made",
  banner: "Banner",
  bannerAlign: "Banner position",
};

/** An action as one select value, and back. */
function valueOf(action: PropertyAction): string {
  if (action.kind === "builtin") return `builtin:${action.field}`;
  if (action.kind === "existing") return `existing:${action.definitionId}`;
  if (action.kind === "create") return `create:${action.type}`;
  return action.kind;
}

function propertyLabel(action: PropertyAction, definitions: readonly ExistingDefinition[]): string {
  if (action.kind === "builtin") return BUILTIN_LABEL[action.field];
  if (action.kind === "existing") return definitions.find(({ id }) => id === action.definitionId)?.name ?? "Your property";
  if (action.kind === "create") return `New: ${PROPERTY_TYPE_LABELS[action.type].toLowerCase()}`;
  return action.kind === "text" ? "In the text" : "Leave out";
}

export function PropertyList({
  entries,
  actionFor,
  definitions,
  onChange,
}: {
  entries: readonly PropertyCensusEntry[];
  actionFor: (entry: PropertyCensusEntry) => PropertyAction;
  definitions: readonly ExistingDefinition[];
  onChange: (entry: PropertyCensusEntry, action: PropertyAction) => void;
}) {
  return (
    <ul className={LIST}>
      {entries.map((entry) => {
        const action = actionFor(entry);
        const builtin = entry.suggested.kind === "builtin" ? entry.suggested.field : null;
        const pick = (value: string | null) => {
          const [kind, rest] = (value ?? "ignore").split(":");
          const definition = definitions.find(({ id }) => id === rest);
          if (kind === "builtin" && builtin) onChange(entry, { kind, field: builtin });
          else if (kind === "existing" && definition) onChange(entry, { kind, definitionId: definition.id, type: definition.type });
          else if (kind === "create") onChange(entry, { kind, name: entry.label, type: rest as PropertyType, options: rest === "select" ? entry.values : [] });
          else onChange(entry, { kind: kind === "text" ? "text" : "ignore" });
        };
        return (
          <li key={entry.keyId} className="flex items-center gap-3 px-4 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base sm:text-sm">{entry.label}</span>
              <span className="block truncate text-[13px] text-muted-foreground">
                {counted(entry.files, "note")}
                {entry.values[0] ? `, like ${entry.values[0]}` : ""}
              </span>
            </span>
            <Select value={valueOf(action)} onValueChange={pick}>
              <SelectTrigger aria-label={`${entry.label} becomes ${propertyLabel(action, definitions)}`} className="max-w-[48%] shrink-0">
                <SelectValue>
                  <span className="truncate">{propertyLabel(action, definitions)}</span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false} align="end" className="w-60">
                {builtin ? <SelectItem value={`builtin:${builtin}`}>{BUILTIN_LABEL[builtin]}</SelectItem> : null}
                <SelectItem value="text">In the text of the note</SelectItem>
                <SelectItem value="ignore">Leave out</SelectItem>
                {definitions.length > 0 ? (
                  <SelectGroup className="px-0">
                    <SelectLabel className="px-3">A property you have</SelectLabel>
                    {definitions.map((definition) => (
                      <SelectItem key={definition.id} value={`existing:${definition.id}`}>
                        {definition.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ) : null}
                <SelectGroup className="px-0">
                  <SelectLabel className="px-3">A new property</SelectLabel>
                  {PROPERTY_TYPES.map((type) => (
                    <SelectItem key={type} value={`create:${type}`}>
                      {PROPERTY_TYPE_LABELS[type]}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </li>
        );
      })}
    </ul>
  );
}

// --- Tags --------------------------------------------------------------------

const TAG_LABEL: Record<TagActionKind, string> = {
  existing: "Your tag",
  create: "New tag",
  link: "Link",
  both: "Tag and link",
  ignore: "Leave out",
};

export function TagList({
  entries,
  decisionFor,
  tags,
  onChange,
}: {
  entries: readonly TagCensusEntry[];
  decisionFor: (entry: TagCensusEntry) => TagDecision;
  tags: readonly ExistingTag[];
  onChange: (entry: TagCensusEntry, decision: TagDecision) => void;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);

  return (
    <ul className={LIST}>
      {entries.map((entry) => {
        const decision = decisionFor(entry);
        const kind = tagActionKind(decision);
        // The tag it goes to when tagged at all, whatever is chosen now.
        const tagged = decision.tag ?? entry.suggested.tag ?? { createName: tagNameFor(entry.label) };
        const name = "createName" in tagged ? tagged.createName : (tags.find(({ id }) => id === tagged.existingId)?.name ?? entry.label);
        const isNew = decision.tag !== null && "createName" in decision.tag;
        const kinds: TagActionKind[] = ["existingId" in tagged ? "existing" : "create", ...(entry.isPageTitle ? (["both", "link"] as const) : []), "ignore"];
        return (
          <li key={entry.valueId} className="px-4 py-2.5">
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base sm:text-sm">{entry.label}</span>
                <span className="block truncate text-[13px] text-muted-foreground">
                  {counted(entry.files, "note")}
                  {decision.tag && name !== entry.label ? `, as ${name || "no tag, until it has a name"}` : ""}
                </span>
              </span>
              {isNew ? (
                <button
                  type="button"
                  aria-label={`Rename the tag ${name}`}
                  aria-expanded={renaming === entry.valueId}
                  onClick={() => setRenaming(renaming === entry.valueId ? null : entry.valueId)}
                  className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:size-9"
                >
                  <Pencil className="size-4" aria-hidden />
                </button>
              ) : null}
              <Select
                value={kind}
                onValueChange={(next: TagActionKind | null) => onChange(entry, { tag: next === "link" || next === "ignore" || !next ? null : tagged, link: next === "link" || next === "both" })}
              >
                <SelectTrigger aria-label={`${entry.label} becomes ${TAG_LABEL[kind]}`} className="shrink-0">
                  <SelectValue>{TAG_LABEL[kind]}</SelectValue>
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false} align="end" className="w-44">
                  {kinds.map((option) => (
                    <SelectItem key={option} value={option}>
                      {TAG_LABEL[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {isNew && renaming === entry.valueId ? (
              <Input
                autoFocus
                value={name}
                aria-label={`Tag name for ${entry.label}`}
                // Dash's tag search stops at a space, so a tag can't hold one.
                onChange={(event) => onChange(entry, { ...decision, tag: { createName: event.target.value.replace(/\s+/g, "-") } })}
                onKeyDown={(event) => event.key === "Enter" && setRenaming(null)}
                className="my-1.5 max-sm:h-11"
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
