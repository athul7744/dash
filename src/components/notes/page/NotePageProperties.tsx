"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  Globe,
  Hash,
  List,
  Plus,
  Smile,
  Trash2,
  Type,
} from "lucide-react";
import { format, parseISO } from "date-fns";

import { IconPicker } from "@/components/notes/IconPicker";
import { SpriteIcon } from "@/components/notes/SpriteIcon";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DrawnCheck } from "@/components/motion/DrawnCheck";
import { tickedBox } from "@/lib/shared/flourish";
import { cn } from "@/lib/shared/utils";

import {
  usePropertyDefinitions,
  type PropertyDefinitionRow,
} from "@/hooks/use-property-definitions";
import { useOptimisticValue } from "@/hooks/use-optimistic-value";
import {
  createPropertyDefinition,
  parseCustomPropertyValues,
  updatePropertyDefinitionConfig,
} from "@/lib/notes/properties";
import { updateNotePageCustomValue } from "@/lib/notes/notes";
import type { JsonValue } from "@/lib/notes/notes";

import {
  PROPERTY_TYPES,
  PROPERTY_TYPE_LABELS,
  type PropertyDefinitionConfig,
  type PropertyType,
  type ResolvedPageProperty,
} from "./types";
import { parseDefinitionConfig, resolveProperties, getOptionBadgeStyle } from "@/lib/notes/property-helpers";

// ---------------------------------------------------------------------------
// Icon map
// ---------------------------------------------------------------------------

const PROPERTY_TYPE_ICONS: Record<PropertyType, typeof Type> = {
  text: Type,
  number: Hash,
  date: CalendarIcon,
  select: List,
  checkbox: Check,
  url: Globe,
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Custom Select Editor with search, dynamic option creation, and clear action
// ---------------------------------------------------------------------------

function SelectPropertyValueEditor({
  property,
  value,
  onChange,
}: {
  property: ResolvedPageProperty;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const options = property.config.options ?? [];

  const currentValue = typeof value === "string" ? value : "";

  const filteredOptions = options.filter((opt) =>
    opt.toLowerCase().includes(search.toLowerCase())
  );

  const showCreateOption =
    search.trim() !== "" &&
    !options.some((opt) => opt.toLowerCase() === search.trim().toLowerCase());

  const handleSelect = (val: string) => {
    onChange(val || null);
    setOpen(false);
    setSearch("");
  };

  const handleCreateOption = async () => {
    const trimmed = search.trim();
    if (!trimmed) return;
    const nextOptions = [...options, trimmed];
    await updatePropertyDefinitionConfig(property.definitionId, {
      ...property.config,
      options: nextOptions,
    });
    onChange(trimmed);
    setOpen(false);
    setSearch("");
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(
          "flex h-11 sm:h-8 w-full items-center justify-start border-0 bg-transparent px-1.5 text-sm font-normal text-left shadow-none transition-colors rounded cursor-pointer",
          !currentValue && "text-muted-foreground"
        )}
      >
        {currentValue ? (
          <span className={cn("px-2 py-0.5 rounded text-sm font-medium", getOptionBadgeStyle(currentValue))}>
            {currentValue}
          </span>
        ) : (
          "Empty"
        )}
      </PopoverTrigger>
      <PopoverContent className="w-56 p-1.5" align="start">
        <div className="space-y-1.5">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search or create option..."
            className="h-11 sm:h-8 text-sm px-2 focus-visible:ring-1 focus-visible:ring-ring border-muted/50"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (showCreateOption) {
                  handleCreateOption();
                } else if (filteredOptions.length > 0) {
                  handleSelect(filteredOptions[0]);
                }
              }
            }}
          />
          <div className="max-h-48 overflow-y-auto space-y-0.5">
            {filteredOptions.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => handleSelect(opt)}
                className="flex w-full items-center min-h-11 gap-2 rounded-xl px-2 text-sm sm:min-h-8 text-foreground hover:bg-muted/70 transition-colors text-left"
              >
                <span className={cn("px-2 py-0.5 rounded text-sm font-medium", getOptionBadgeStyle(opt))}>
                  {opt}
                </span>
                {currentValue === opt && (
                  <Check className="h-3 w-3 ml-auto text-muted-foreground" />
                )}
              </button>
            ))}
            {filteredOptions.length === 0 && !showCreateOption && (
              <p className="p-2 text-sm text-muted-foreground text-center">
                No options found
              </p>
            )}
            {showCreateOption && (
              <button
                type="button"
                onClick={handleCreateOption}
                className="flex w-full items-center gap-1 rounded px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted/70 hover:text-foreground transition-colors text-left"
              >
                <span className="text-muted-foreground">Create</span>
                <span className={cn("px-2 py-0.5 rounded text-sm font-medium max-w-[120px] truncate", getOptionBadgeStyle(search.trim()))}>
                  {search.trim()}
                </span>
              </button>
            )}
            {currentValue && (
              <>
                <div className="h-px bg-border/40 my-1" />
                <button
                  type="button"
                  onClick={() => handleSelect("")}
                  className="flex w-full items-center rounded px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted/70 hover:text-destructive transition-colors text-left"
                >
                  Clear value
                </button>
              </>
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------------------
// Value editors
// ---------------------------------------------------------------------------

function PillValue({ value, onClick, placeholder = "Empty" }: { value: string | null; onClick: () => void; placeholder?: string }) {
  if (!value) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="flex h-11 sm:h-8 w-full items-center justify-start bg-transparent px-1.5 text-sm text-muted-foreground hover:text-muted-foreground transition-colors text-left"
      >
        {placeholder}
      </button>
    );
  }
  
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-11 sm:h-8 w-full items-center justify-start bg-transparent text-left group/pill"
    >
      <span className="px-2 py-0.5 rounded-md text-sm font-medium bg-muted/60 text-foreground group-hover/pill:bg-muted transition-colors truncate max-w-full">
        {value}
      </span>
    </button>
  );
}

function PropertyValueEditor({
  property,
  onChange,
}: {
  property: ResolvedPageProperty;
  onChange: (value: unknown) => void;
}) {
  // While a field is being edited it shows its own draft and ignores the page's
  // value; once it isn't, it shows the page's value directly. The page's value
  // is replaced by the database copy each time a debounced write lands, and that
  // copy is older than anything typed during the round trip — following it
  // mid-edit reverts the input, and the next keystroke saves the reverted text.
  const [isFocused, setIsFocusedState] = useState(false);
  const [draft, setDraft] = useState<unknown>(property.value);
  const setIsFocused = (next: boolean) => {
    // Seeded as editing starts, so the draft begins from what is on screen.
    if (next && !isFocused) setDraft(property.value);
    setIsFocusedState(next);
  };
  const localValue = isFocused ? draft : property.value;

  const handleChange = (newValue: unknown) => {
    setDraft(newValue);
    onChange(newValue);
  };

  switch (property.type) {
    case "checkbox":
      return (
        <div className="flex items-center h-11 sm:h-8 px-1.5">
          <button
            type="button"
            onClick={(event) => {
              tickedBox(event.currentTarget, localValue !== true);
              handleChange(localValue !== true);
            }}
            onFocus={() => setIsFocused(true)}
            onBlur={() => setIsFocused(false)}
            className={cn(
              "relative flex size-[18px] shrink-0 items-center justify-center rounded border transition-colors after:absolute after:-inset-3 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
              localValue === true
                ? "border-emerald-600 bg-emerald-600 text-white"
                : "border-muted-foreground/30 bg-transparent hover:border-muted-foreground/60"
            )}
            aria-label="Toggle checkbox"
          >
            <DrawnCheck on={localValue === true} className="size-3" />
          </button>
        </div>
      );

    case "select":
      return (
        <SelectPropertyValueEditor
          property={property}
          value={localValue}
          onChange={handleChange}
        />
      );

    case "date": {
      const selectedDate = typeof localValue === "string" && localValue ? parseISO(localValue) : undefined;
      return (
        <Popover open={isFocused} onOpenChange={setIsFocused}>
          <PopoverTrigger
            className={cn(
              "flex h-11 sm:h-8 w-full items-center justify-start border-0 bg-transparent text-left shadow-none transition-colors rounded cursor-pointer outline-none",
              !localValue ? "px-1.5 text-sm text-muted-foreground hover:text-muted-foreground" : ""
            )}
          >
            {selectedDate ? (
              <span className="px-2 py-0.5 rounded-md text-sm font-medium bg-muted/60 text-foreground hover:bg-muted transition-colors truncate max-w-full">
                {format(selectedDate, "MMM d, yyyy")}
              </span>
            ) : "Empty"}
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              selected={selectedDate}
              clearable
              onSelect={(date) => {
                const dateStr = date ? format(date, "yyyy-MM-dd") : null;
                handleChange(dateStr);
                setIsFocused(false);
              }}
              initialFocus
            />
          </PopoverContent>
        </Popover>
      );
    }

    case "number":
      if (!isFocused) {
        return <PillValue value={typeof localValue === "number" ? String(localValue) : null} onClick={() => setIsFocused(true)} />;
      }
      return (
        <Input
          type="number"
          value={typeof localValue === "number" ? String(localValue) : ""}
          onChange={(e) => {
            const val = e.target.value;
            handleChange(val === "" ? null : Number(val));
          }}
          onBlur={() => setIsFocused(false)}
          autoFocus
          className="h-11 sm:h-8 w-full border-0 bg-transparent px-1.5 text-sm shadow-none focus-visible:ring-0 transition-colors rounded"
        />
      );

    case "url":
      if (!isFocused) {
        return (
          <div className="flex items-center gap-1 w-full">
            {typeof localValue === "string" && localValue && /^https?:\/\//i.test(localValue) && (
              <a
                href={localValue}
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted-foreground hover:text-primary p-1 rounded hover:bg-muted transition-colors shrink-0"
                title="Open URL"
              >
                <Globe className="h-3 w-3" />
              </a>
            )}
            <PillValue value={typeof localValue === "string" ? localValue : null} onClick={() => setIsFocused(true)} />
          </div>
        );
      }
      return (
        <div className="flex items-center gap-1 w-full">
          <Input
            type="url"
            value={typeof localValue === "string" ? localValue : ""}
            onChange={(e) => handleChange(e.target.value || null)}
            onBlur={() => setIsFocused(false)}
            autoFocus
            className="h-11 sm:h-8 flex-1 border-0 bg-transparent px-1.5 text-sm shadow-none focus-visible:ring-0 transition-colors rounded"
          />
        </div>
      );

    default: // text
      if (!isFocused) {
        return <PillValue value={typeof localValue === "string" ? localValue : null} onClick={() => setIsFocused(true)} />;
      }
      return (
        <Input
          type="text"
          value={typeof localValue === "string" ? localValue : ""}
          onChange={(e) => handleChange(e.target.value || null)}
          onBlur={() => setIsFocused(false)}
          autoFocus
          className="h-11 sm:h-8 w-full border-0 bg-transparent px-1.5 text-sm shadow-none focus-visible:ring-0 transition-colors rounded"
        />
      );
  }
}

// ---------------------------------------------------------------------------
// Property Row
// ---------------------------------------------------------------------------

function PropertyRow({
  property,
  onValueChange,
  onRemove,
}: {
  property: ResolvedPageProperty;
  onValueChange: (definitionId: string, value: unknown) => void;
  onRemove: (definitionId: string) => void;
}) {
  const Icon = PROPERTY_TYPE_ICONS[property.type] ?? Type;

  return (
    <div className="group flex items-center">
      <div className="flex w-32 items-center gap-1.5 text-muted-foreground select-none shrink-0">
        <Popover>
          <PopoverTrigger aria-label={`Change the icon of ${property.name}`} className="flex size-11 -ml-3 -mr-1.5 items-center justify-center rounded-full hover:bg-muted sm:size-7 transition-colors text-muted-foreground">
            {property.config.icon ? (
              <SpriteIcon name={property.config.icon} size={14} />
            ) : (
              <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            )}
          </PopoverTrigger>
          <PopoverContent className="w-auto rounded-2xl p-2" align="start">
            <IconPicker
              value={property.config.icon}
              onSelect={(icon) => {
                void updatePropertyDefinitionConfig(property.definitionId, {
                  ...property.config,
                  icon,
                });
              }}
              onClear={() => {
                const nextConfig = { ...property.config };
                delete nextConfig.icon;
                void updatePropertyDefinitionConfig(property.definitionId, nextConfig);
              }}
            />
          </PopoverContent>
        </Popover>
        <span className="truncate text-sm font-normal">{property.name}</span>
      </div>
      <div className="flex-1 min-w-0 flex items-center gap-2">
        <PropertyValueEditor
          property={property}
          onChange={(value) => onValueChange(property.definitionId, value)}
        />
      </div>
      <button
        type="button"
        onClick={() => onRemove(property.definitionId)}
        className="ml-1 flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-all hover:bg-accent hover:text-red-700 focus-visible:opacity-100 sm:size-8 sm:opacity-0 sm:group-hover:opacity-100 dark:hover:text-red-300"
        aria-label={`Remove ${property.name}`}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Add property popover
// ---------------------------------------------------------------------------

function AddPropertyPopover({
  definitions,
  assignedIds,
  onAssignExisting,
  onCreateNew,
}: {
  definitions: PropertyDefinitionRow[];
  assignedIds: Set<string>;
  onAssignExisting: (definitionId: string) => void;
  onCreateNew: (name: string, type: PropertyType, config?: PropertyDefinitionConfig) => void;
}) {
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState<PropertyType>("text");
  const [newIcon, setNewIcon] = useState<string | null>(null);
  const [selectOptionsText, setSelectOptionsText] = useState("");
  const [showCreate, setShowCreate] = useState(false);

  const unassigned = definitions.filter((def) => !assignedIds.has(def.id));

  const handleCreate = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const config: PropertyDefinitionConfig = {};
    if (newIcon) {
      config.icon = newIcon;
    }
    if (newType === "select") {
      const options = selectOptionsText
        .split(",")
        .map((o) => o.trim())
        .filter((o) => o.length > 0);
      if (options.length > 0) {
        config.options = options;
      }
    }
    onCreateNew(trimmed, newType, config);
    setNewName("");
    setNewType("text");
    setNewIcon(null);
    setSelectOptionsText("");
    setShowCreate(false);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={(nextOpen) => { setOpen(nextOpen); if (!nextOpen) setShowCreate(false); }}>
      <PopoverTrigger
        className="inline-flex size-11 items-center justify-center rounded-full transition-colors sm:size-8 text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label="Add a property"
      >
        <Plus className="size-4" />
      </PopoverTrigger>
      <PopoverContent className="w-64 space-y-2 p-3" align="start">
        {!showCreate ? (
          <>
            {unassigned.length > 0 ? (
              <div className="space-y-0.5">
                <p className="px-1 text-sm font-medium text-muted-foreground">
                  Existing properties
                </p>
                {unassigned.map((def) => {
                  const Icon = PROPERTY_TYPE_ICONS[(def.type as PropertyType) ?? "text"] ?? Type;
                  const config = parseDefinitionConfig(def.config);
                  return (
                    <button
                      key={def.id}
                      type="button"
                      onClick={() => {
                        onAssignExisting(def.id);
                        setOpen(false);
                      }}
                      className="flex w-full items-center min-h-11 gap-2 rounded-xl px-2 text-sm sm:min-h-8 text-foreground transition-colors hover:bg-muted"
                    >
                      {config.icon ? (
                        <SpriteIcon name={config.icon} size={14} />
                      ) : (
                        <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                      )}
                      <span className="truncate">{def.name}</span>
                      <span className="ml-auto text-sm text-muted-foreground">{PROPERTY_TYPE_LABELS[(def.type as PropertyType) ?? "text"]}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="flex w-full items-center gap-2 rounded-lg border border-dashed border-border/60 px-2 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Plus className="h-3.5 w-3.5" />
              Create new property
            </button>
          </>
        ) : (
          <div className="space-y-2.5">
            <p className="px-1 text-sm font-medium text-muted-foreground">
              New property
            </p>
            <div className="flex gap-2">
              <Popover>
                <PopoverTrigger className="flex size-11 items-center justify-center rounded-full border border-input sm:size-9 bg-transparent hover:bg-muted transition-colors shrink-0">
                  {newIcon ? (
                    <SpriteIcon name={newIcon} size={16} />
                  ) : (
                    <Smile className="h-4 w-4 text-muted-foreground" />
                  )}
                </PopoverTrigger>
                <PopoverContent className="w-auto rounded-2xl p-2" align="start">
                  <IconPicker
                    value={newIcon}
                    onSelect={(icon) => setNewIcon(icon)}
                    onClear={() => setNewIcon(null)}
                  />
                </PopoverContent>
              </Popover>
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Property name"
                className="h-11 sm:h-9 sm:text-sm"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleCreate();
                  }
                }}
              />
            </div>
            <Select value={newType} onValueChange={(val) => setNewType(val as PropertyType)}>
              <SelectTrigger className="h-11 sm:h-9 sm:text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PROPERTY_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {PROPERTY_TYPE_LABELS[type]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {newType === "select" && (
              <Input
                value={selectOptionsText}
                onChange={(e) => setSelectOptionsText(e.target.value)}
                placeholder="Options (comma-separated)"
                className="h-11 sm:h-9 sm:text-sm"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleCreate();
                  }
                }}
              />
            )}
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowCreate(false)}
                className="h-11 sm:h-8 px-2.5 text-sm"
              >
                Back
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleCreate}
                disabled={!newName.trim()}
                className="h-11 sm:h-8 px-3 text-sm"
              >
                Create
              </Button>
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function NotePageProperties({
  pageId,
  pageProperties,
}: {
  pageId: string;
  pageProperties: Record<string, unknown>;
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

  /** `undefined` takes the property off the page. */
  const setValue = useCallback(
    (definitionId: string, value: unknown) => {
      const next = { ...customValuesRef.current, [definitionId]: value };
      if (value === undefined) delete next[definitionId];
      // Before the next render, so a second change in the same tick builds on it.
      customValuesRef.current = next;
      setOptimisticCustomValues(next);
      updateNotePageCustomValue(pageId, definitionId, value as JsonValue | undefined);
    },
    [pageId, setOptimisticCustomValues]
  );

  const handleRemoveProperty = useCallback((definitionId: string) => setValue(definitionId, undefined), [setValue]);

  const handleAssignExisting = useCallback(
    (definitionId: string) => {
      const def = definitions.find((d) => d.id === definitionId);
      if (!def) return;

      const defaultValue =
        (def.type as PropertyType) === "checkbox" ? false : null;
      setValue(definitionId, defaultValue);
      setIsExpanded(true);
    },
    [definitions, setValue]
  );

  const handleCreateNew = useCallback(
    async (name: string, type: PropertyType, config?: PropertyDefinitionConfig) => {
      const defId = await createPropertyDefinition(name, type, config);

      // Optimistically surface the definition immediately
      setOptimisticDefs((prev) => [
        ...prev,
        {
          id: defId,
          user_id: "",
          name,
          type,
          config: JSON.stringify(config ?? {}),
          created_at: new Date().toISOString(),
        } as PropertyDefinitionRow,
      ]);

      const defaultValue = type === "checkbox" ? false : null;
      setValue(defId, defaultValue);
      setIsExpanded(true);
    },
    [setValue]
  );

  return (
    <div
      className="not-in-picture mt-1"
    >
      <div className="flex items-center justify-between group/header">
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          aria-expanded={isExpanded}
          className="-ml-1 flex h-11 items-center gap-1.5 rounded-md pr-3 pl-1 text-sm font-medium text-muted-foreground outline-none transition-colors select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown
            className={cn(
              "size-4 transition-transform duration-200",
              !isExpanded && "-rotate-90"
            )}
          />
          Properties
        </button>

        <div className="opacity-0 group-hover/header:opacity-100 transition-opacity flex items-center md:focus-within:opacity-100 md:[&:has(:focus-visible)]:opacity-100 max-md:opacity-100">
          <AddPropertyPopover
            definitions={definitions}
            assignedIds={assignedIds}
            onAssignExisting={handleAssignExisting}
            onCreateNew={handleCreateNew}
          />
        </div>
      </div>

      {resolvedProperties.length > 0 ? (
        <div
          className="grid transition-[grid-template-rows] duration-200 ease-in-out"
          style={{ gridTemplateRows: isExpanded ? "1fr" : "0fr" }}
        >
          <div className="overflow-hidden">
            <div className="space-y-[1px] pl-3 border-l border-border ml-[5px]">
              {resolvedProperties.map((prop) => (
                <PropertyRow
                  key={prop.definitionId}
                  property={prop}
                  onValueChange={setValue}
                  onRemove={handleRemoveProperty}
                />
              ))}
            </div>
          </div>
        </div>
      ) : isExpanded ? (
        <p className="pl-6 py-1.5 text-sm text-muted-foreground">
          No properties assigned. Use + to add one.
        </p>
      ) : null}
    </div>
  );
}
