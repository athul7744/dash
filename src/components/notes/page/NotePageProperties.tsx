"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronRight, ExternalLink, Plus, X } from "lucide-react";
import { format, isValid, parseISO } from "date-fns";

import { DrawnCheck } from "@/components/motion/DrawnCheck";
import { FoldingRow, FoldingRows } from "@/components/motion/LeavingItems";
import { IconPicker } from "@/components/notes/IconPicker";
import { ManagePropertiesDialog } from "@/components/notes/ManagePropertiesDialog";
import { PROPERTY_TYPE_ICONS } from "@/components/notes/query-block-helpers";
import { SpriteIcon } from "@/components/notes/SpriteIcon";
import { useToast } from "@/components/toast/ToastProvider";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useOptimisticValue } from "@/hooks/use-optimistic-value";
import { usePropertyDefinitions, type PropertyDefinitionRow } from "@/hooks/use-property-definitions";
import { useNoteStore } from "@/components/notes/locked/note-store-context";
import type { JsonValue } from "@/lib/notes/notes";
import { parseCustomPropertyValues, updatePropertyDefinitionConfig } from "@/lib/notes/properties";
import { getOptionBadgeStyle, resolveProperties } from "@/lib/notes/property-helpers";
import { ticked } from "@/lib/shared/flourish";
import { cn } from "@/lib/shared/utils";

import type { PropertyType, ResolvedPageProperty } from "./types";

// Every part of a row centers on the row's first line, 48px tall on a phone and 40px beside a mouse.
const LINE = "py-3.5 text-[15px] leading-5 sm:py-2.5 sm:text-sm sm:leading-5";
const CONTROL =
  "grid h-12 w-11 shrink-0 place-items-center rounded-[12px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:h-10 sm:w-9";
const VALUE = "block w-full min-w-0 rounded-[10px] text-left outline-none focus-visible:ring-2 focus-visible:ring-ring";
/** The box a value is typed in. Its margins and padding add up to `LINE`'s, so nothing moves on a press. */
const FIELD =
  "-mx-2 my-1.5 block w-[calc(100%+1rem)] min-w-0 rounded-[10px] bg-field px-2 py-2 text-[15px] leading-5 text-foreground outline-none sm:my-1 sm:py-1.5 sm:text-sm sm:leading-5";
const OPTION = "inline-block max-w-full truncate rounded-full px-2.5 py-1 text-[13px] leading-[18px] font-medium";
/** A line of a menu. */
const ITEM =
  "flex min-h-11 w-full items-center gap-2.5 rounded-[12px] px-2.5 text-left text-[15px] outline-none transition-colors hover:bg-accent focus-visible:bg-accent sm:min-h-9 sm:text-sm";

function PropertyIcon({ type, icon, size = 18 }: { type: PropertyType; icon?: string; size?: number }) {
  const Icon = PROPERTY_TYPE_ICONS[type] ?? PROPERTY_TYPE_ICONS.text;
  return icon ? <SpriteIcon name={icon} size={size} /> : <Icon style={{ width: size, height: size }} className="shrink-0 text-muted-foreground" aria-hidden />;
}

// ─── Values ──────────────────────────────────────────────────────────────────

function OptionValue({ property, value, onChange }: { property: ResolvedPageProperty; value: string | null; onChange: (value: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const options = property.config.options ?? [];
  const typed = search.trim();
  const shown = options.filter((option) => option.toLowerCase().includes(typed.toLowerCase()));
  const canCreate = typed !== "" && !options.some((option) => option.toLowerCase() === typed.toLowerCase());

  // What was searched for goes with the menu, however it closes.
  const setShown = (next: boolean) => {
    setOpen(next);
    if (!next) setSearch("");
  };
  const choose = (next: string | null) => {
    onChange(next);
    setShown(false);
  };
  const create = async () => {
    await updatePropertyDefinitionConfig(property.definitionId, { ...property.config, options: [...options, typed] });
    choose(typed);
  };

  return (
    <Popover open={open} onOpenChange={setShown}>
      <PopoverTrigger aria-label={`${property.name}: ${value ?? "empty"}`} className={cn(VALUE, "flex h-12 items-center text-[15px] sm:h-10 sm:text-sm", !value && "text-muted-foreground")}>
        {value ? <span className={cn(OPTION, getOptionBadgeStyle(value))}>{value}</span> : "Empty"}
      </PopoverTrigger>
      <PopoverContent className="w-64 gap-1.5 p-2" align="start">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={options.length > 0 ? "Find or add an option" : "Add an option"}
          aria-label="Find or add an option"
          className="max-sm:h-11 max-sm:px-4 sm:h-9 sm:text-sm"
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (canCreate) void create();
            else if (shown.length > 0) choose(shown[0]);
          }}
        />
        <div className="max-h-56 overflow-y-auto">
          {shown.map((option) => (
            <button key={option} type="button" onClick={() => choose(option)} className={ITEM}>
              <span className={cn(OPTION, getOptionBadgeStyle(option))}>{option}</span>
              {value === option ? <Check className="ml-auto size-4 shrink-0 text-app" aria-label="Chosen" /> : null}
            </button>
          ))}
          {canCreate ? (
            <button type="button" onClick={() => void create()} className={ITEM}>
              <Plus className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className={cn(OPTION, getOptionBadgeStyle(typed))}>{typed}</span>
            </button>
          ) : null}
          {value ? (
            <button type="button" onClick={() => choose(null)} className={cn(ITEM, "text-muted-foreground")}>
              <X className="size-4 shrink-0" aria-hidden />
              Clear
            </button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function DateValue({ property, value, onChange }: { property: ResolvedPageProperty; value: string | null; onChange: (value: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const parsed = value ? parseISO(value) : undefined;
  // Text that is no date (an import can leave some) is shown as it is: `format` throws on it.
  const selected = parsed && isValid(parsed) ? parsed : undefined;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={cn(VALUE, LINE, !value && "text-muted-foreground")}>{selected ? format(selected, "d MMM yyyy") : (value ?? "Empty")}</PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start" aria-label={property.name}>
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected}
          clearable
          onSelect={(date) => {
            onChange(date ? format(date, "yyyy-MM-dd") : null);
            setOpen(false);
          }}
          initialFocus
        />
      </PopoverContent>
    </Popover>
  );
}

/** Text, a number or a link: read as a line, typed in the same place. */
function TypedValue({ property, value, onChange }: { property: ResolvedPageProperty; value: string | null; onChange: (value: unknown) => void }) {
  // While a field is being edited it shows its own draft and ignores the page's
  // value; once it isn't, it shows the page's value directly. The page's value
  // is replaced by the database copy each time a debounced write lands, and that
  // copy is older than anything typed during the round trip — following it
  // mid-edit reverts the input, and the next keystroke saves the reverted text.
  const [draft, setDraft] = useState<string | null>(null);

  if (draft !== null) {
    const field = {
      value: draft,
      "aria-label": property.name,
      autoFocus: true,
      onBlur: () => setDraft(null),
      onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
        // Both finish. What was typed is already saved.
        if ((event.key !== "Enter" && event.key !== "Escape") || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.currentTarget.blur();
      },
    };
    const type = (text: string) => {
      setDraft(text);
      onChange(text === "" ? null : property.type === "number" ? Number(text) : text);
    };
    if (property.type !== "text") {
      return (
        <input
          {...field}
          type={property.type}
          inputMode={property.type === "number" ? "decimal" : "url"}
          onChange={(event) => type(event.target.value)}
          className={cn(FIELD, "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none")}
        />
      );
    }
    return (
      <textarea
        {...field}
        rows={1}
        // One line of text, however many it wraps to.
        onChange={(event) => type(event.target.value.replace(/\n/g, " "))}
        onFocus={(event) => event.currentTarget.setSelectionRange(draft.length, draft.length)}
        className={cn(FIELD, "field-sizing-content resize-none overflow-hidden")}
      />
    );
  }

  const isUrl = property.type === "url";
  return (
    <>
      <button
        type="button"
        onClick={() => setDraft(value ?? "")}
        title={isUrl ? (value ?? undefined) : undefined}
        className={cn(VALUE, LINE, isUrl ? "truncate" : "[overflow-wrap:anywhere]", !value && "text-muted-foreground", property.type === "number" && "tabular-nums")}
      >
        {value ? (isUrl ? value.replace(/^https?:\/\/(www\.)?|\/$/gi, "") : value) : "Empty"}
      </button>
      {isUrl && value && /^https?:\/\//i.test(value) ? (
        <a href={value} target="_blank" rel="noopener noreferrer" title="Open link" aria-label={`Open ${property.name}`} className={CONTROL}>
          <ExternalLink className="size-4" aria-hidden />
        </a>
      ) : null}
    </>
  );
}

function CheckValue({ property, isOn, onChange }: { property: ResolvedPageProperty; isOn: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="flex h-12 items-center sm:h-10">
      <button
        type="button"
        role="checkbox"
        aria-checked={isOn}
        aria-label={property.name}
        onClick={(event) => {
          ticked(event.currentTarget, !isOn);
          onChange(!isOn);
        }}
        className={cn(
          "relative grid size-[22px] shrink-0 place-items-center rounded-[7px] border-2 transition-colors duration-300 outline-none after:absolute after:-inset-3 focus-visible:ring-2 focus-visible:ring-ring sm:size-[18px] sm:rounded-[6px]",
          isOn ? "border-emerald-600 bg-emerald-600 text-white" : "border-muted-foreground/50 hover:border-emerald-600",
        )}
      >
        <DrawnCheck on={isOn} className="size-[13px] sm:size-[11px]" />
      </button>
    </div>
  );
}

function PropertyValue({ property, onChange }: { property: ResolvedPageProperty; onChange: (value: unknown) => void }) {
  const text = typeof property.value === "string" && property.value !== "" ? property.value : null;
  switch (property.type) {
    case "checkbox":
      return <CheckValue property={property} isOn={property.value === true} onChange={onChange} />;
    case "select":
      return <OptionValue property={property} value={text} onChange={onChange} />;
    case "date":
      return <DateValue property={property} value={text} onChange={onChange} />;
    case "number":
      return <TypedValue property={property} value={typeof property.value === "number" ? String(property.value) : null} onChange={onChange} />;
    default:
      return <TypedValue property={property} value={text} onChange={onChange} />;
  }
}

// ─── A row ───────────────────────────────────────────────────────────────────

function PropertyRow({
  property,
  isReadOnly,
  onValueChange,
  onRemove,
}: {
  property: ResolvedPageProperty;
  isReadOnly: boolean;
  onValueChange: (definitionId: string, value: unknown) => void;
  onRemove: (property: ResolvedPageProperty) => void;
}) {
  const setIcon = (icon: string | null) => {
    const config = { ...property.config };
    if (icon) config.icon = icon;
    else delete config.icon;
    void updatePropertyDefinitionConfig(property.definitionId, config);
  };

  return (
    <div className="flex items-start pl-1 pr-1">
      <Popover>
        <PopoverTrigger aria-label={`Change the icon of ${property.name}`} className={CONTROL}>
          <PropertyIcon type={property.type} icon={property.config.icon} />
        </PopoverTrigger>
        <PopoverContent className="w-auto p-2" align="start">
          <IconPicker value={property.config.icon} onSelect={setIcon} onClear={() => setIcon(null)} />
        </PopoverContent>
      </Popover>
      <span className={cn(LINE, "w-[34%] max-w-44 shrink-0 pr-3 text-muted-foreground select-none [overflow-wrap:anywhere]")}>{property.name}</span>
      <div className={cn("flex min-w-0 flex-1 items-start", isReadOnly && "pr-3")}>
        <PropertyValue property={property} onChange={(value) => onValueChange(property.definitionId, value)} />
      </div>
      {isReadOnly ? null : (
        <button type="button" onClick={() => onRemove(property)} title="Remove" aria-label={`Remove ${property.name}`} className={CONTROL}>
          <X className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

export function NotePageProperties({
  pageId,
  pageProperties,
  isReadOnly = false,
}: {
  pageId: string;
  pageProperties: Record<string, unknown>;
  isReadOnly?: boolean;
}) {
  const { definitions: dbDefinitions } = usePropertyDefinitions();
  const [isExpanded, setIsExpanded] = useState(false);

  // Optimistic definitions overlay for newly created properties
  const [optimisticDefs, setOptimisticDefs] = useState<PropertyDefinitionRow[]>([]);

  // Drop an optimistic definition once the database has it. The list below
  // already hides one that is in the database, but a definition kept here after
  // it lands comes back as "pending" the moment it is deleted elsewhere.
  //
  // Adjusted during render, keyed on the ids in both lists: `handleCreateNew`
  // adds its entry after awaiting the write, so the query can return the new
  // row first, and a prune keyed on the database alone would already have run.
  // Ids, not array identity, because they are all pruning depends on.
  const pruneKey = `${dbDefinitions.map((d) => d.id).join(",")}|${optimisticDefs.map((d) => d.id).join(",")}`;
  const [prunedAgainst, setPrunedAgainst] = useState(pruneKey);
  if (prunedAgainst !== pruneKey) {
    setPrunedAgainst(pruneKey);
    const dbIds = new Set(dbDefinitions.map((d) => d.id));
    setOptimisticDefs((prev) => {
      const remaining = prev.filter((d) => !dbIds.has(d.id));
      return remaining.length === prev.length ? prev : remaining;
    });
  }

  const definitions = useMemo(() => {
    if (optimisticDefs.length === 0) return dbDefinitions;
    const dbIds = new Set(dbDefinitions.map((d) => d.id));
    // Keep only optimistic defs not yet in DB
    const pending = optimisticDefs.filter((d) => !dbIds.has(d.id));
    return [...dbDefinitions, ...pending];
  }, [dbDefinitions, optimisticDefs]);

  const dbCustomValues = useMemo(
    () => parseCustomPropertyValues(pageProperties),
    [pageProperties]
  );

  // Optimistic overlay: immediately reflects user actions before DB write flushes.
  const [customValues, setOptimisticCustomValues] = useOptimisticValue(dbCustomValues);

  const customValuesRef = useRef(customValues);
  useEffect(() => {
    customValuesRef.current = customValues;
  }, [customValues]);

  const assignedIds = useMemo(
    () => new Set(Object.keys(customValues)),
    [customValues]
  );

  const resolvedProperties = useMemo(
    () => resolveProperties(definitions, customValues),
    [definitions, customValues]
  );

  const store = useNoteStore();
  /** `undefined` takes the property off the page. */
  const setValue = useCallback(
    (definitionId: string, value: unknown) => {
      const next = { ...customValuesRef.current, [definitionId]: value };
      if (value === undefined) delete next[definitionId];
      // Before the next render, so a second change in the same tick builds on it.
      customValuesRef.current = next;
      setOptimisticCustomValues(next);
      store.setCustomValue(pageId, definitionId, value as JsonValue | undefined);
    },
    [pageId, setOptimisticCustomValues, store]
  );

  const { toast } = useToast();
  const handleRemoveProperty = useCallback(
    ({ definitionId, name, value }: ResolvedPageProperty) => {
      setValue(definitionId, undefined);
      toast({ message: `Removed “${name}”`, actionLabel: "Undo", onAction: () => setValue(definitionId, value) });
    },
    [setValue, toast],
  );

  const handleAdd = useCallback(
    (definition: PropertyDefinitionRow) => {
      // One made just now may not have come back from the database yet.
      setOptimisticDefs((prev) => (dbDefinitions.some((d) => d.id === definition.id) ? prev : [...prev, definition]));
      setValue(definition.id, definition.type === "checkbox" ? false : null);
      setIsExpanded(true);
    },
    [dbDefinitions, setValue],
  );

  const [isAdding, setIsAdding] = useState(false);
  const count = resolvedProperties.length;

  return (
    <div className="not-in-picture mt-1">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          aria-expanded={isExpanded}
          className="-ml-1 flex h-11 items-center gap-1.5 rounded-full pr-3 pl-1 text-sm font-medium text-muted-foreground outline-none transition-colors select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronRight className={cn("size-4 transition-transform duration-200 motion-reduce:transition-none", isExpanded && "rotate-90")} aria-hidden />
          Properties
          {count > 0 ? <span className="font-normal tabular-nums">{count}</span> : null}
        </button>
        {isReadOnly ? null : (
          <button
            type="button"
            onClick={() => setIsAdding(true)}
            aria-label="Add a property"
            title="Add a property"
            className="-mr-3 grid size-11 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:-mr-2.5 sm:size-9"
          >
            <Plus className="size-[18px]" aria-hidden />
          </button>
        )}
      </div>

      <FoldingRows>
        {isExpanded ? (
          <FoldingRow key="fields" className="">
            {/* The space under the card folds with it, so the text below never jumps. */}
            <div className="pb-4" inert={isReadOnly}>
              <div className={count > 0 ? "rounded-[18px] border border-border bg-card" : undefined}>
                <FoldingRows>
                  {resolvedProperties.map((property) => (
                    <FoldingRow key={property.definitionId}>
                      <PropertyRow property={property} isReadOnly={isReadOnly} onValueChange={setValue} onRemove={handleRemoveProperty} />
                    </FoldingRow>
                  ))}
                  {count === 0 ? (
                    <FoldingRow key="none" className="">
                      <p className="pl-[23px] text-[15px] text-muted-foreground sm:text-sm">No properties yet.{isReadOnly ? null : " Add one with +."}</p>
                    </FoldingRow>
                  ) : null}
                </FoldingRows>
              </div>
            </div>
          </FoldingRow>
        ) : null}
      </FoldingRows>

      {isReadOnly ? null : <ManagePropertiesDialog open={isAdding} onOpenChange={setIsAdding} note={{ has: assignedIds, onAdd: handleAdd }} />}
    </div>
  );
}
