"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Lock, Plus } from "lucide-react";
import { format, isValid, parseISO } from "date-fns";

import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { DrawnCheck } from "@/components/motion/DrawnCheck";
import { ticked } from "@/lib/shared/flourish";
import { cn } from "@/lib/shared/utils";
import { getTagColorClasses, getTagDotClass } from "@/lib/tasks/colors";
import { TagSelector } from "@/components/tags/TagSelector";
import type { PropertyDefinitionRow } from "@/hooks/use-property-definitions";
import type { PropertyDefinitionConfig } from "@/components/notes/page/types";
import type { Tag as TagRecord } from "@/lib/powersync/AppSchema";
import { updateNotePageCustomValue } from "@/lib/notes/notes";
import type { JsonValue } from "@/lib/notes/notes";
import { setEntityTags } from "@/lib/tags/entity-tags";
import { updatePropertyDefinitionConfig } from "@/lib/notes/properties";
import { getOptionBadgeStyle, parseDefinitionConfig } from "@/lib/notes/property-helpers";
import { useOptimisticValue } from "@/hooks/use-optimistic-value";
import { EDITOR_MENU_ACTION } from "@/components/notes/editor/menu-position";
import { QueryMenu } from "@/components/notes/QueryBlockMenu";
import { getPropertyType } from "./query-block-sql";

/** A cell's value fills the cell, so all of it can be pressed. */
const CELL = "flex min-h-11 w-full min-w-0 cursor-pointer items-center rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-10";

const Option = ({ name }: { name: string }) => (
  <span className={cn("truncate rounded-md px-1.5 py-0.5 text-xs font-medium", getOptionBadgeStyle(name))}>{name}</span>
);

function InlineTagsCell({
  pageId,
  tagIds: upstreamTagIds,
  allTags,
}: {
  pageId: string;
  tagIds: string[];
  allTags: (TagRecord & { id: string })[];
}) {
  const [tagIds, setOptimisticTagIds] = useOptimisticValue<string[]>(upstreamTagIds);

  const resolvedTags = tagIds
    .map((id) => allTags.find((t) => t.id === id))
    .filter(Boolean) as (TagRecord & { id: string })[];

  return (
    <TagSelector
      selectedTagIds={tagIds}
      onSelectedTagIdsChange={(next) => {
        setOptimisticTagIds(next);
        void setEntityTags(pageId, "note", next);
      }}
      density="compact"
      triggerLabel="—"
      triggerClassName="h-auto min-h-11 w-full justify-start sm:min-h-10 border-none bg-transparent px-0 py-0 text-muted-foreground hover:bg-transparent"
      popoverWidthClassName="w-[220px]"
      showSelectedTags={false}
      maxSelected={5}
      triggerContent={
        resolvedTags.length > 0 ? (
          <div className="flex items-center gap-1 flex-wrap">
            {resolvedTags.map((tag) => (
              <span
                key={tag.id}
                className={cn(
                  "inline-flex h-5 shrink-0 items-center gap-1 rounded-md px-1.5 py-0 text-xs font-medium shadow-none",
                  getTagColorClasses(tag.color || "slate"),
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", getTagDotClass(tag.color || "slate"))} />
                {tag.name}
              </span>
            ))}
          </div>
        ) : (
          <span className="text-muted-foreground">—</span>
        )
      }
    />
  );
}

function InlineCheckbox({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const checked = value === true || value === "true";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label="Checked"
      className={CELL}
      onClick={(event) => {
        ticked(event.currentTarget.firstElementChild, !checked);
        onChange(!checked);
      }}
    >
      <span className={cn("grid size-5 place-items-center rounded-md border-2 transition-colors", checked ? "border-emerald-500 bg-emerald-500 text-white" : "border-foreground/40")}>
        <DrawnCheck on={checked} className="size-3" />
      </span>
    </button>
  );
}

function InlineSelect({
  value,
  config,
  definitionId,
  onChange,
}: {
  value: string;
  config: PropertyDefinitionConfig;
  definitionId: string;
  onChange: (v: unknown) => void;
}) {
  const options = config.options ?? [];

  return (
    <QueryMenu
      label="Choose an option"
      items={options.map((option) => ({ value: option, name: option, content: <Option name={option} /> }))}
      selected={value ? [value] : []}
      onPick={(option) => onChange(option === value ? null : option)}
      searchable
      empty="No options"
      chevron={false}
      triggerClassName={CELL}
      footer={(search, close) =>
        search && !options.some((option) => option.toLowerCase() === search.toLowerCase()) ? (
          <button
            type="button"
            className={EDITOR_MENU_ACTION}
            onClick={() => {
              void updatePropertyDefinitionConfig(definitionId, { ...config, options: [...options, search] }).then(() => onChange(search));
              close();
            }}
          >
            <Plus className="text-muted-foreground" aria-hidden />
            Add <Option name={search} />
          </button>
        ) : null
      }
    >
      {value ? <Option name={value} /> : <span className="text-muted-foreground">—</span>}
    </QueryMenu>
  );
}

function InlineDate({ value, onChange }: { value: string; onChange: (v: unknown) => void }) {
  const [open, setOpen] = useState(false);
  const parsed = value ? parseISO(value) : undefined;
  // Text that is no date is shown as it is: `format` throws on it, and that would take the whole table down.
  const date = parsed && isValid(parsed) ? parsed : undefined;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={CELL}>
        {value ? <span className="truncate">{date ? format(date, "MMM d, yyyy") : value}</span> : <span className="text-muted-foreground">—</span>}
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={date}
          clearable
          onSelect={(next) => {
            onChange(next ? format(next, "yyyy-MM-dd") : null);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** Text or a number: read as a line, typed in the same place, saved on leaving it. */
function InlineTyped({ value, isNumber, onChange }: { value: unknown; isNumber: boolean; onChange: (v: unknown) => void }) {
  const [editing, setEditing] = useState(false);
  const saved = value != null && value !== "" ? String(value) : "";
  // What is typed and not saved yet.
  const typed = useRef<string | null>(null);
  const save = () => {
    const text = typed.current;
    typed.current = null;
    // Only a change is saved: an empty cell that is pressed and left must not put the property on the note.
    // The note's own properties only take a real number.
    if (text !== null && text !== saved) onChange(text === "" ? null : isNumber ? Number(text) : text);
  };
  // A field taken away while it is typed in gets no blur.
  const saveOnLeaving = useEffectEvent(save);
  useEffect(() => () => saveOnLeaving(), []);

  if (editing) {
    return (
      <Input
        type={isNumber ? "number" : "text"}
        className="h-9 w-full px-2.5 text-base sm:h-8 sm:text-[13px]"
        defaultValue={saved}
        autoFocus
        onChange={(e) => { typed.current = e.target.value; }}
        onBlur={() => { save(); setEditing(false); }}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      />
    );
  }
  return (
    <button type="button" className={cn(CELL, isNumber && "tabular-nums")} onClick={() => setEditing(true)}>
      {saved ? <span className="truncate">{saved}</span> : <span className="text-muted-foreground">—</span>}
    </button>
  );
}

// --- Exported main cell router ---
export function InlineCellValue({
  pageId,
  propertyId,
  value,
  definitions,
  allTags,
  tagIds = [],
  locked = false,
}: {
  pageId: string;
  propertyId: string;
  value: unknown;
  definitions: PropertyDefinitionRow[];
  allTags: (TagRecord & { id: string })[];
  tagIds?: string[];
  /** Its values are encrypted: a table can neither show nor change them. */
  locked?: boolean;
}) {
  const propType = getPropertyType(propertyId, definitions);

  const [effectiveValue, setOptimisticValue] = useOptimisticValue<unknown>(value);

  // Built-in read-only columns
  if (propertyId === "__created_at__" || propertyId === "__updated_at__") {
    const dateStr = value as string | null;
    // Checked rather than caught: a throw from inside returned JSX escapes to
    // the nearest error boundary, which for an unreadable date means losing the
    // whole table instead of one cell.
    const parsed = dateStr ? parseISO(dateStr) : null;
    if (!parsed || !isValid(parsed)) return <span className="text-muted-foreground">—</span>;
    return <span>{format(parsed, "MMM d, yyyy")}</span>;
  }

  if (propertyId === "__tags__") {
    return <InlineTagsCell pageId={pageId} tagIds={tagIds} allTags={allTags} />;
  }

  if (locked) return <Lock role="img" aria-label="Locked" className="size-3.5 text-muted-foreground" />;

  const updateValue = (nextValue: unknown) => {
    setOptimisticValue(nextValue);
    updateNotePageCustomValue(pageId, propertyId, nextValue as JsonValue);
  };

  if (propType === "checkbox") {
    return <InlineCheckbox value={effectiveValue} onChange={updateValue} />;
  }
  if (propType === "select") {
    const config = parseDefinitionConfig(definitions.find((d) => d.id === propertyId)?.config);
    return <InlineSelect value={effectiveValue as string} config={config} definitionId={propertyId} onChange={updateValue} />;
  }
  if (propType === "date") {
    return <InlineDate value={effectiveValue as string} onChange={updateValue} />;
  }
  // text, url, number
  return <InlineTyped value={effectiveValue} isNumber={propType === "number"} onChange={updateValue} />;
}
