"use client";

import * as React from "react";
import { useQuery } from "@powersync/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, ChevronDown, Columns3, Plus, Trash2, X } from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { FORM_HEADLINE, FORM_TITLE, PILL, PILL_OFF, PILL_ON } from "@/components/ui/form-rows";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { FormHead } from "@/components/shell/FormHead";
import { SectionLabel } from "@/components/shell/SectionLabel";
import { usePropertyDefinitions, type PropertyDefinitionRow } from "@/hooks/use-property-definitions";
import {
  createPropertyDefinition,
  PROPERTY_USES_QUERY,
  deletePropertyDefinition,
  updatePropertyDefinitionName,
  updatePropertyDefinitionConfig,
} from "@/lib/notes/properties";
import { getOptionBadgeStyle, parseDefinitionConfig } from "@/lib/notes/property-helpers";
import { DURATION, EASE } from "@/lib/shared/motion";
import { cn } from "@/lib/shared/utils";
import { PROPERTY_TYPES, PROPERTY_TYPE_LABELS, type PropertyType, type PropertyDefinitionConfig } from "@/components/notes/page/types";
import { IconPicker } from "@/components/notes/IconPicker";
import { PROPERTY_TYPE_ICONS } from "@/components/notes/query-block-helpers";
import { SpriteIcon } from "@/components/notes/SpriteIcon";

/** What each kind holds, for someone who hasn't used one. */
const TYPE_HINTS: Record<PropertyType, string> = {
  text: "A few words, like an author or a place.",
  number: "A number, like pages or a price.",
  date: "A day, picked from a calendar.",
  select: "One choice from a list you make.",
  checkbox: "Yes or no.",
  url: "A link you can open.",
};

const FIELD =
  "h-11 min-w-0 flex-1 rounded-[12px] border border-input bg-field px-3 text-base text-foreground outline-none placeholder:text-muted-foreground focus:border-app sm:h-9 sm:text-sm";

interface ManagePropertiesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The note it was opened from. Each property can then be put on it, and a new one is at once. */
  note?: { has: ReadonlySet<string>; onAdd: (definition: PropertyDefinitionRow) => void };
}

const counted = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function SelectOptions({ options, onChange }: { options: string[]; onChange: (options: string[]) => void }) {
  const [draft, setDraft] = React.useState("");
  const add = () => {
    const option = draft.trim();
    setDraft("");
    if (option && !options.some((known) => known.toLowerCase() === option.toLowerCase())) onChange([...options, option]);
  };

  return (
    <div className="space-y-2">
      {options.length > 0 ? (
        <ul aria-label="Options" className="flex flex-wrap gap-1.5">
          {options.map((option) => (
            <li key={option} className={cn("inline-flex h-9 items-center rounded-full pl-3 text-sm font-medium sm:h-8", getOptionBadgeStyle(option))}>
              {option}
              <button
                type="button"
                onClick={() => onChange(options.filter((other) => other !== option))}
                aria-label={`Remove ${option}`}
                className="relative grid size-9 place-items-center rounded-full opacity-70 outline-none after:absolute after:-inset-y-1 after:inset-x-0 hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring sm:size-8"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex items-center gap-2">
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            add();
          }}
          aria-label="New option"
          placeholder={options.length > 0 ? "Another option" : "First option, like To read"}
          className={FIELD}
        />
        <Button type="button" variant="outline" onClick={add} disabled={!draft.trim()} className="max-sm:h-11">
          Add
        </Button>
      </div>
    </div>
  );
}

/** One property: what it is, and everything that can change about it once pressed. */
function PropertyRow({
  definition,
  uses,
  open,
  onToggle,
  onDelete,
  onRename,
  onUpdateConfig,
  onNote,
  onAdd,
}: {
  definition: PropertyDefinitionRow;
  /** How many notes have it. */
  uses: number;
  open: boolean;
  onToggle: () => void;
  onDelete: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onUpdateConfig: (id: string, config: PropertyDefinitionConfig) => void;
  /** Whether the open note has it. */
  onNote: boolean;
  /** Puts it on the open note, when there is one. */
  onAdd?: (definition: PropertyDefinitionRow) => void;
}) {
  const reduce = useReducedMotion();
  const saved = definition.name ?? "";
  const [draft, setDraft] = React.useState<string | null>(null);
  const [isIconOpen, setIsIconOpen] = React.useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = React.useState(false);
  const panelId = React.useId();

  const type = (definition.type ?? "text") as PropertyType;
  const config = React.useMemo(() => parseDefinitionConfig(definition.config), [definition.config]);
  const options = config.options ?? [];
  const Icon = PROPERTY_TYPE_ICONS[type] ?? PROPERTY_TYPE_ICONS.text;
  const icon = config.icon ? <SpriteIcon name={config.icon} size={18} /> : <Icon className="size-[18px] text-muted-foreground" aria-hidden />;

  const commitName = () => {
    const name = draft?.trim();
    setDraft(null);
    if (name && name !== saved) onRename(definition.id, name);
  };
  const setIcon = (next: string | undefined) => {
    const { icon: _old, ...rest } = config;
    onUpdateConfig(definition.id, next ? { ...rest, icon: next } : rest);
    setIsIconOpen(false);
  };

  const about = [
    PROPERTY_TYPE_LABELS[type] ?? type,
    ...(type === "select" ? [options.length > 0 ? counted(options.length, "option") : "no options yet"] : []),
    uses > 0 ? `on ${counted(uses, "note")}` : "not used yet",
  ].join(" · ");

  return (
    <li className="border-t border-border first:border-t-0">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={panelId}
          className="flex min-h-15 min-w-0 flex-1 items-center gap-3 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-muted">{icon}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-base font-semibold sm:text-[15px]">{saved || "Untitled"}</span>
            <span className="block truncate text-[13px] text-muted-foreground">{about}</span>
          </span>
          <ChevronDown className={cn("size-5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
        </button>
        {!onAdd ? null : onNote ? (
          <span className="inline-flex w-20 shrink-0 items-center justify-center gap-1 text-sm text-muted-foreground">
            <Check className="size-4" aria-hidden />
            Added
          </span>
        ) : (
          <button type="button" onClick={() => onAdd(definition)} aria-label={`Add ${saved} to this note`} className={cn(PILL, "w-20 justify-center bg-app-tint text-app outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
            Add
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            id={panelId}
            initial={reduce ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={reduce ? undefined : { height: 0, opacity: 0 }}
            transition={{ duration: DURATION.base, ease: EASE.standard }}
            className="overflow-hidden"
          >
            <div className="space-y-3 px-0.5 pt-1 pb-4">
              <div className="flex items-center gap-2">
                <Popover open={isIconOpen} onOpenChange={setIsIconOpen}>
                  <PopoverTrigger
                    aria-label={`Change the icon of ${saved}`}
                    title="Change icon"
                    className="grid size-11 shrink-0 place-items-center rounded-[12px] border border-input bg-field outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:size-9"
                  >
                    {icon}
                  </PopoverTrigger>
                  <PopoverContent className="w-auto rounded-2xl p-2" side="bottom" align="start">
                    <IconPicker value={config.icon} onSelect={setIcon} onClear={() => setIcon(undefined)} />
                  </PopoverContent>
                </Popover>
                <input
                  value={draft ?? saved}
                  aria-label={`Rename ${saved}`}
                  maxLength={60}
                  onChange={(event) => setDraft(event.target.value)}
                  onBlur={commitName}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                    if (event.key !== "Escape" || draft === null) return;
                    // The first press gives the name back; the next closes the dialog.
                    event.stopPropagation();
                    setDraft(null);
                  }}
                  className={cn(FIELD, "font-semibold")}
                />
              </div>

              {type === "select" ? <SelectOptions options={options} onChange={(next) => onUpdateConfig(definition.id, { ...config, options: next })} /> : null}

              <Button type="button" variant="ghost" onClick={() => setIsDeleteOpen(true)} className="-ml-2.5 text-red-700 max-sm:h-11 dark:text-red-300">
                <Trash2 aria-hidden />
                Delete property
              </Button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &ldquo;{saved}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              {uses > 0 ? `${counted(uses, "note")} ${uses === 1 ? "loses" : "lose"} what you filled in for it. ` : ""}It can&rsquo;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction destructive onClick={() => onDelete(definition.id)}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}

/**
 * The properties notes can have: a new one is named and given its kind at the top,
 * and each of the others opens in place to be renamed, given options or deleted.
 * Opened from a note, it also puts them on that note.
 */
export function ManagePropertiesDialog({ open, onOpenChange, note }: ManagePropertiesDialogProps) {
  const { definitions: dbDefinitions } = usePropertyDefinitions();

  // Optimistic state overlays
  const [optimisticAdds, setOptimisticAdds] = React.useState<PropertyDefinitionRow[]>([]);
  const [optimisticDeletes, setOptimisticDeletes] = React.useState<Set<string>>(new Set());
  const [optimisticEdits, setOptimisticEdits] = React.useState<Map<string, Partial<PropertyDefinitionRow>>>(new Map());

  // Merge optimistic state with DB definitions
  const definitions = React.useMemo(() => {
    const dbIds = new Set(dbDefinitions.map((d) => d.id));

    // Apply edits to existing definitions, filter out deleted
    const edited = dbDefinitions
      .filter((d) => !optimisticDeletes.has(d.id))
      .map((d) => {
        const edits = optimisticEdits.get(d.id);
        return edits ? { ...d, ...edits } : d;
      });

    // Add optimistic creates not yet in DB
    const pending = optimisticAdds.filter((d) => !dbIds.has(d.id));

    return [...edited, ...pending];
  }, [dbDefinitions, optimisticAdds, optimisticDeletes, optimisticEdits]);

  // Clear optimistic state as the DB catches up.
  //
  // Adjusted during the render that brings the new rows in, rather than in an
  // effect afterwards: an overlay that outlives the row it was standing in for
  // is drawn once more before it clears, which is a visible flicker on a list
  // this short. On the first render there is nothing to reconcile, so this only
  // does work when the query actually returns something new.
  const [reconciledAgainst, setReconciledAgainst] = React.useState(dbDefinitions);
  if (reconciledAgainst !== dbDefinitions) {
    setReconciledAgainst(dbDefinitions);
    const dbIds = new Set(dbDefinitions.map((d) => d.id));
    // Clear adds that are now in DB
    setOptimisticAdds((prev) => {
      const remaining = prev.filter((d) => !dbIds.has(d.id));
      return remaining.length === prev.length ? prev : remaining;
    });
    // Clear deletes that are no longer in DB
    setOptimisticDeletes((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const id of prev) {
        if (!dbIds.has(id)) { next.delete(id); changed = true; }
      }
      return changed ? next : prev;
    });
    // Clear edits for rows that now match
    setOptimisticEdits((prev) => {
      if (prev.size === 0) return prev;
      const next = new Map(prev);
      for (const [id, edits] of prev) {
        const dbRow = dbDefinitions.find((d) => d.id === id);
        if (!dbRow) { next.delete(id); continue; }
        const nameMatch = !edits.name || dbRow.name === edits.name;
        const configMatch = !edits.config || dbRow.config === edits.config;
        if (nameMatch && configMatch) next.delete(id);
      }
      return next.size === prev.size ? prev : next;
    });
  }

  const { data: useRows = [] } = useQuery<{ id: string; n: number }>(open ? PROPERTY_USES_QUERY : "SELECT NULL AS id, 0 AS n WHERE 0");
  const uses = React.useMemo(() => new Map(useRows.map((row) => [row.id, row.n])), [useRows]);

  // From a note, the ones it lacks come first. Decided as the dialog opens, so none moves when it is added.
  const [wasOpen, setWasOpen] = React.useState(false);
  const [hadAtOpen, setHadAtOpen] = React.useState<ReadonlySet<string>>();
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setHadAtOpen(note?.has);
  }
  const listed = hadAtOpen ? [...definitions.filter((d) => !hadAtOpen.has(d.id)), ...definitions.filter((d) => hadAtOpen.has(d.id))] : definitions;

  const [openId, setOpenId] = React.useState<string | null>(null);
  const [newName, setNewName] = React.useState("");
  const [newType, setNewType] = React.useState<PropertyType>("text");
  const name = newName.trim();
  const taken = definitions.some((definition) => (definition.name ?? "").trim().toLowerCase() === name.toLowerCase());
  const canAdd = name !== "" && !taken;

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canAdd) return;
    const type = newType;
    setNewName("");

    const id = await createPropertyDefinition(name, type);
    const created = { id, user_id: "", name, type, config: "{}", created_at: new Date().toISOString() } as PropertyDefinitionRow;
    setOptimisticAdds((prev) => [...prev, created]);
    note?.onAdd(created);
    // A list to choose from is of no use until it has something in it.
    if (type === "select") setOpenId(id);
  };

  const handleDelete = (id: string) => {
    setOptimisticDeletes((prev) => new Set(prev).add(id));
    void deletePropertyDefinition(id);
  };

  const handleRename = (id: string, name: string) => {
    setOptimisticEdits((prev) => {
      const next = new Map(prev);
      next.set(id, { ...(prev.get(id) ?? {}), name });
      return next;
    });
    void updatePropertyDefinitionName(id, name);
  };

  const handleUpdateConfig = (id: string, config: PropertyDefinitionConfig) => {
    setOptimisticEdits((prev) => {
      const next = new Map(prev);
      next.set(id, { ...(prev.get(id) ?? {}), config: JSON.stringify(config) });
      return next;
    });
    void updatePropertyDefinitionConfig(id, config);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setOpenId(null);
      }}
    >
      <DialogContent data-app="notes" className="grid max-h-[88dvh] grid-rows-[auto_minmax(0,1fr)] gap-5 sm:max-h-[80vh] sm:max-w-md">
        <form onSubmit={handleCreate} className="min-w-0">
          <FormHead mark={Columns3} title={<DialogTitle className={FORM_TITLE}>Properties</DialogTitle>}>
            <div className="flex items-center gap-3">
              <input
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                aria-label="New property"
                placeholder="New property"
                maxLength={60}
                className={FORM_HEADLINE}
              />
              <Button type="submit" disabled={!canAdd} className="font-heading font-bold max-sm:h-11">
                <Plus aria-hidden />
                Add
              </Button>
            </div>
          </FormHead>

          <div role="radiogroup" aria-label="Kind" className="mt-4 flex flex-wrap gap-1.5">
            {PROPERTY_TYPES.map((type) => {
              const Icon = PROPERTY_TYPE_ICONS[type];
              return (
                <button
                  key={type}
                  type="button"
                  role="radio"
                  aria-checked={newType === type}
                  onClick={() => setNewType(type)}
                  className={cn(PILL, "gap-1.5 px-3.5", newType === type ? PILL_ON : PILL_OFF)}
                >
                  <Icon className="size-4" aria-hidden />
                  {PROPERTY_TYPE_LABELS[type]}
                </button>
              );
            })}
          </div>
          <p aria-live="polite" className="mt-2.5 text-sm text-muted-foreground">
            {name && taken ? `You already have “${name}”.` : TYPE_HINTS[newType]}
          </p>
        </form>

        <div className="flex min-h-0 min-w-0 flex-col">
          <SectionLabel count={definitions.length} className="mb-1.5">Yours</SectionLabel>
          <div className="-mx-2 min-h-24 flex-1 overflow-y-auto overscroll-contain px-2">
            {definitions.length === 0 ? (
              <p className="py-6 text-center font-serif text-base text-muted-foreground">No properties yet. Add one to note things like an author, a rating or a due date.</p>
            ) : (
              <ul>
                {listed.map((definition) => (
                  <PropertyRow
                    key={definition.id}
                    definition={definition}
                    uses={Math.max(uses.get(definition.id) ?? 0, note?.has.has(definition.id) ? 1 : 0)}
                    open={openId === definition.id}
                    onToggle={() => setOpenId((current) => (current === definition.id ? null : definition.id))}
                    onDelete={handleDelete}
                    onRename={handleRename}
                    onUpdateConfig={handleUpdateConfig}
                    onNote={note?.has.has(definition.id) ?? false}
                    onAdd={note?.onAdd}
                  />
                ))}
              </ul>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
