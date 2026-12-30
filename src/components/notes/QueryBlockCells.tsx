"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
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
import type { Tag as TagRecord } from "@/lib/powersync/AppSchema";
import { updateNotePageCustomValue } from "@/lib/notes/notes";
import type { JsonValue } from "@/lib/notes/notes";
import { setEntityTags } from "@/lib/tags/entity-tags";
import { updatePropertyDefinitionConfig } from "@/lib/notes/properties";
import { useOptimisticValue } from "@/hooks/use-optimistic-value";
import { EDITOR_MENU_ACTION } from "@/components/notes/editor/menu-position";
import { QueryMenu } from "@/components/notes/QueryBlockMenu";
import { getPropertyType } from "./query-block-sql";
import { getOptionBadgeStyle, getPropertyOptions } from "./query-block-helpers";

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

  const handleChange = (nextTagIds: string[]) => {
    setOptimisticTagIds(nextTagIds);
    void setEntityTags(pageId, "note", nextTagIds);
  };

  const resolvedTags = tagIds
    .map((id) => allTags.find((t) => t.id === id))
    .filter(Boolean) as (TagRecord & { id: string })[];

  return (
    <TagSelector
      selectedTagIds={tagIds}
      onSelectedTagIdsChange={handleChange}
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
  options,
  onChange,
  definitionId,
  definitions,
}: {
  value: string;
  options: string[];
  onChange: (v: unknown) => void;
  definitionId: string;
  definitions: PropertyDefinitionRow[];
}) {
  const createOption = async (option: string) => {
    const def = definitions.find((d) => d.id === definitionId);
    const config = def?.config ? JSON.parse(def.config) : {};
    await updatePropertyDefinitionConfig(definitionId, { ...config, options: [...(config.options ?? []), option] });
    onChange(option);
  };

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
              void createOption(search);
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
  const dateVal = value ? (() => { try { return parseISO(value); } catch { return undefined; } })() : undefined;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={CELL}>
        {dateVal ? (
          <span>{format(dateVal, "MMM d, yyyy")}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={dateVal}
          clearable
          onSelect={(date) => {
            onChange(date ? format(date, "yyyy-MM-dd") : null);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

function InlineNumber({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const [editing, setEditing] = useState(false);
  // The note's own properties only take a real number.
  const save = (text: string) => (text === "" ? null : Number(text));
  const display = value != null && value !== "" ? String(value) : null;

  if (editing) {
    return (
      <Input
        type="number"
        className="h-9 w-full px-2.5 text-base sm:h-8 sm:text-[13px]"
        defaultValue={display ?? ""}
        autoFocus
        onBlur={(e) => { onChange(save(e.target.value)); setEditing(false); }}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      />
    );
  }
  return (
    <button type="button" className={cn(CELL, "tabular-nums")} onClick={() => setEditing(true)}>
      {display ?? <span className="text-muted-foreground">—</span>}
    </button>
  );
}

function InlineText({ value, onChange }: { value: string; onChange: (v: unknown) => void }) {
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <Input
        type="text"
        className="h-9 w-full px-2.5 text-base sm:h-8 sm:text-[13px]"
        defaultValue={value ?? ""}
        autoFocus
        onBlur={(e) => { onChange(e.target.value || null); setEditing(false); }}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      />
    );
  }
  return (
    <button type="button" className={CELL} onClick={() => setEditing(true)}>
      {value ? <span className="truncate">{value}</span> : <span className="text-muted-foreground">—</span>}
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
}: {
  pageId: string;
  propertyId: string;
  value: unknown;
  definitions: PropertyDefinitionRow[];
  allTags: (TagRecord & { id: string })[];
  tagIds?: string[];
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

  const updateValue = (nextValue: unknown) => {
    setOptimisticValue(nextValue);
    updateNotePageCustomValue(pageId, propertyId, nextValue as JsonValue);
  };

  if (propType === "checkbox") {
    return <InlineCheckbox value={effectiveValue} onChange={updateValue} />;
  }
  if (propType === "select") {
    return <InlineSelect value={effectiveValue as string} options={getPropertyOptions(propertyId, definitions)} onChange={updateValue} definitionId={propertyId} definitions={definitions} />;
  }
  if (propType === "date") {
    return <InlineDate value={effectiveValue as string} onChange={updateValue} />;
  }
  if (propType === "number") {
    return <InlineNumber value={effectiveValue} onChange={updateValue} />;
  }
  // text, url, title
  return <InlineText value={effectiveValue as string} onChange={updateValue} />;
}
