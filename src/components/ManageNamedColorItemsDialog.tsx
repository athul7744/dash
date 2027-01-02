"use client";

import * as React from "react";
import { Plus, Trash2, type LucideIcon } from "lucide-react";
import { v4 as uuidv4 } from "uuid";

import { Button } from "@/components/ui/button";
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
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Picker, PickerContent, PickerTrigger } from "@/components/ui/picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { cn } from "@/lib/shared/utils";
import { FORM_HEADLINE, FORM_TITLE } from "@/components/ui/form-rows";
import { HEADER_ACTION } from "@/components/ui/tool-button";
import { ColorSwatches } from "@/components/ui/color-swatches";
import { FormHead } from "@/components/shell/FormHead";
import { SectionLabel } from "@/components/shell/SectionLabel";

type ManagedColorItem = {
  id: string;
  name: string | null;
  color?: string | null;
  category?: string | null;
};

export type ManagedColorDraft = {
  id: string;
  name: string;
  color: string;
  category?: string;
};

type ManagedColorOverlay = {
  name?: string | null;
  color?: string | null;
  category?: string | null;
  pendingCreate?: boolean;
};

type TriggerConfig = {
  icon: LucideIcon;
  label: string;
  /** Optional accent hover for the app's ONE primary action; omit to stay neutral. */
};

export type CategoryOption = { value: string; label: string };

type ManageNamedColorItemsDialogProps<TItem extends ManagedColorItem> = {
  title: string;
  createLabel: string;
  emptyLabel: string;
  existingLabel: string;
  placeholder: string;
  itemTypeLabel: string;
  /** What stays behind when one is deleted, for the question that asks first. */
  deleteNote?: string;
  colors: readonly string[];
  defaultColor: string;
  items: TItem[];
  trigger: TriggerConfig;
  children?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
  getDotClass: (color: string) => string;
  getItemClass: (color: string) => string;
  onCreate: (item: ManagedColorDraft) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onUpdateColor: (id: string, color: string) => void | Promise<void>;
  /** When provided, item names become inline-editable (rename on Enter/blur). */
  onRename?: (id: string, name: string) => void | Promise<void>;
  /** When provided, each row gets a category dropdown and the create form a picker. */
  categoryOptions?: readonly CategoryOption[];
  defaultCategory?: string;
  onUpdateCategory?: (id: string, category: string) => void | Promise<void>;
};

function ItemRow<TItem extends ManagedColorItem>({
  item,
  itemTypeLabel,
  deleteNote,
  colors,
  getDotClass,
  getItemClass,
  onDelete,
  onUpdateColor,
  onRename,
  categoryOptions,
  onUpdateCategory,
}: {
  item: TItem | ManagedColorDraft;
  itemTypeLabel: string;
  deleteNote?: string;
  colors: readonly string[];
  getDotClass: (color: string) => string;
  getItemClass: (color: string) => string;
  onDelete: (id: string) => Promise<void>;
  onUpdateColor: (id: string, color: string) => void | Promise<void>;
  onRename?: (id: string, name: string) => void | Promise<void>;
  categoryOptions?: readonly CategoryOption[];
  onUpdateCategory?: (id: string, category: string) => void | Promise<void>;
}) {
  const [isColorPickerOpen, setIsColorPickerOpen] = React.useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = React.useState(false);
  const [nameDraft, setNameDraft] = React.useState(item.name ?? "");
  const nameFocusedRef = React.useRef(false);
  const resolvedColor = item.color ?? null;
  const fallbackColor = colors[0];

  // Keep the input in sync with synced/optimistic name changes while unfocused.
  React.useEffect(() => {
    if (!nameFocusedRef.current) setNameDraft(item.name ?? "");
  }, [item.name]);

  const commitName = () => {
    nameFocusedRef.current = false;
    const trimmed = nameDraft.trim();
    if (onRename && trimmed && trimmed !== (item.name ?? "")) onRename(item.id, trimmed);
    else setNameDraft(item.name ?? "");
  };

  return (
    <div className="flex min-h-13 items-center gap-1 border-t border-border first:border-t-0">
      <div className="flex min-w-0 flex-1 items-center gap-1">
        <Picker open={isColorPickerOpen} onOpenChange={setIsColorPickerOpen}>
          <PickerTrigger
            className="group -ml-2.5 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title={`Change color (${resolvedColor || fallbackColor})`}
            aria-label={`Change ${item.name ?? "item"} color (${resolvedColor || fallbackColor})`}
          >
            <span className={cn("size-[22px] rounded-full transition-transform group-hover:scale-110", getDotClass(resolvedColor || fallbackColor))} />
          </PickerTrigger>
          <PickerContent title={`Color of ${item.name ?? itemTypeLabel}`} className="w-60 p-3">
            <ColorSwatches
              size="sm"
              colors={colors}
              value={resolvedColor ?? fallbackColor}
              onChange={(color) => {
                onUpdateColor(item.id, color);
                setIsColorPickerOpen(false);
              }}
              getDotClass={getDotClass}
              itemTypeLabel={itemTypeLabel}
              getAriaLabel={(color) => `Set ${item.name ?? "item"} color to ${color}`}
            />
          </PickerContent>
        </Picker>
        {onRename ? (
          <input
            value={nameDraft}
            aria-label={`Rename ${item.name ?? itemTypeLabel}`}
            maxLength={30}
            onFocus={() => {
              nameFocusedRef.current = true;
            }}
            onChange={(event) => setNameDraft(event.target.value)}
            onBlur={commitName}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                event.currentTarget.blur();
              } else if (event.key === "Escape") {
                setNameDraft(item.name ?? "");
                event.currentTarget.blur();
              }
            }}
            className={cn(
              "h-9 min-w-0 flex-1 rounded-[10px] px-3 text-base font-semibold outline-none focus:ring-2 focus:ring-ring sm:text-sm",
              getItemClass(resolvedColor || fallbackColor),
            )}
          />
        ) : (
          <span className={cn("truncate rounded-[10px] px-3 py-1.5 text-base font-semibold sm:text-sm", getItemClass(resolvedColor || fallbackColor))}>
            {item.name ?? ""}
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center">
        {categoryOptions && onUpdateCategory && (
          <Select
            value={item.category ?? categoryOptions[0]?.value ?? ""}
            onValueChange={(v: string | null) => v && onUpdateCategory(item.id, v)}
          >
            <SelectTrigger size="sm" aria-label={`Kind of ${item.name ?? itemTypeLabel}`} className="w-auto gap-1 border-none bg-transparent px-2 text-sm text-muted-foreground dark:bg-transparent">
              <span>
                {categoryOptions.find((o) => o.value === (item.category ?? categoryOptions[0]?.value))?.label ??
                  (item.category ?? "")}
              </span>
            </SelectTrigger>
            <SelectContent>
              {categoryOptions.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Delete ${item.name ?? itemTypeLabel}`}
          className="-mr-2 size-11 text-muted-foreground hover:text-destructive"
          onClick={() => setIsDeleteOpen(true)}
        >
          <Trash2 className="size-[18px]" aria-hidden />
        </Button>
      </div>
      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &ldquo;{item.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteNote ? `${deleteNote} ` : ""}It can&rsquo;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              destructive
              onClick={() => void onDelete(item.id)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function ManageNamedColorItemsDialog<TItem extends ManagedColorItem>({
  title,
  createLabel,
  emptyLabel,
  existingLabel,
  placeholder,
  itemTypeLabel,
  deleteNote,
  colors,
  defaultColor,
  items,
  trigger,
  children,
  open,
  onOpenChange,
  hideTrigger = false,
  getDotClass,
  getItemClass,
  onCreate,
  onDelete,
  onUpdateColor,
  onRename,
  categoryOptions,
  defaultCategory,
  onUpdateCategory,
}: ManageNamedColorItemsDialogProps<TItem>) {
  const [newName, setNewName] = React.useState("");
  const [newColor, setNewColor] = React.useState(defaultColor);
  const [newCategory, setNewCategory] = React.useState(defaultCategory ?? categoryOptions?.[0]?.value ?? "");
  const [internalOpen, setInternalOpen] = React.useState(false);
  const [overlays, setOverlays] = React.useState<Map<string, ManagedColorOverlay>>(new Map());
  const TriggerIcon = trigger.icon;
  const resolvedOpen = open ?? internalOpen;

  const handleOpenChange = React.useCallback((nextOpen: boolean) => {
    setInternalOpen(nextOpen);
    onOpenChange?.(nextOpen);
  }, [onOpenChange]);

  // Reset the create form's color when the default changes, and its name each
  // time the dialog opens — done at render time (guarded) rather than in an
  // effect, so there's no cascading-render pass.
  const [prevDefaultColor, setPrevDefaultColor] = React.useState(defaultColor);
  if (prevDefaultColor !== defaultColor) {
    setPrevDefaultColor(defaultColor);
    setNewColor(defaultColor);
  }
  const [prevOpen, setPrevOpen] = React.useState(resolvedOpen);
  if (prevOpen !== resolvedOpen) {
    setPrevOpen(resolvedOpen);
    if (resolvedOpen) setNewName("");
  }

  // Reconcile optimistic overlays against freshly-persisted items when the
  // items array identity changes (again at render time, not via an effect).
  const [reconciledItems, setReconciledItems] = React.useState(items);
  if (reconciledItems !== items) {
    setReconciledItems(items);
    setOverlays((prev) => {
      let didChange = false;
      const next = new Map(prev);

      items.forEach((item) => {
        const existingOverlay = next.get(item.id);
        if (!existingOverlay) return;

        const persistedName = item.name ?? null;
        const persistedColor = item.color ?? null;
        const persistedCategory = item.category ?? null;
        const updatedOverlay = { ...existingOverlay };

        if (updatedOverlay.name === persistedName) {
          delete updatedOverlay.name;
        }

        if (updatedOverlay.color === persistedColor) {
          delete updatedOverlay.color;
        }

        if (updatedOverlay.category === persistedCategory) {
          delete updatedOverlay.category;
        }

        if (
          updatedOverlay.pendingCreate &&
          updatedOverlay.name === undefined &&
          updatedOverlay.color === undefined &&
          updatedOverlay.category === undefined
        ) {
          delete updatedOverlay.pendingCreate;
        }

        if (
          updatedOverlay.name === undefined &&
          updatedOverlay.color === undefined &&
          updatedOverlay.category === undefined &&
          !updatedOverlay.pendingCreate
        ) {
          next.delete(item.id);
          didChange = true;
          return;
        }

        if (
          updatedOverlay.name !== existingOverlay.name ||
          updatedOverlay.color !== existingOverlay.color ||
          updatedOverlay.category !== existingOverlay.category ||
          updatedOverlay.pendingCreate !== existingOverlay.pendingCreate
        ) {
          next.set(item.id, updatedOverlay);
          didChange = true;
        }
      });

      return didChange ? next : prev;
    });
  }

  const visibleItems = React.useMemo(
    () => {
      const persistedIds = new Set(items.map((item) => item.id));
      const optimisticItems = Array.from(overlays.entries())
        .filter(([id, overlay]) => overlay.pendingCreate && !persistedIds.has(id))
        .map(([id, overlay]) => ({
          id,
          name: overlay.name ?? "",
          color: overlay.color ?? defaultColor,
          category: overlay.category ?? defaultCategory ?? null,
        }));

      const mergedItems = [
        ...optimisticItems,
        ...items.map((item) => {
          const overlay = overlays.get(item.id);

          return {
            ...item,
            name: overlay?.name ?? item.name ?? null,
            color: overlay?.color ?? item.color ?? null,
            category: overlay?.category ?? item.category ?? null,
          };
        }),
      ];

      const uniqueItems = new Map<string, (typeof mergedItems)[number]>();
      mergedItems.forEach((item) => {
        if (!uniqueItems.has(item.id)) {
          uniqueItems.set(item.id, item);
        }
      });

      return Array.from(uniqueItems.values());
    },
    [defaultColor, defaultCategory, items, overlays]
  );

  const handleAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedName = newName.trim();
    if (!trimmedName) return;

    const selectedColor = newColor;
    const selectedCategory = categoryOptions ? newCategory : undefined;
    const id = uuidv4();
    setNewName("");
    setNewColor(colors[Math.floor(Math.random() * colors.length)] ?? defaultColor);

    setOverlays((prev) => {
      const next = new Map(prev);
      next.set(id, {
        name: trimmedName,
        color: selectedColor,
        category: selectedCategory ?? null,
        pendingCreate: true,
      });
      return next;
    });

    void onCreate({ id, name: trimmedName, color: selectedColor, category: selectedCategory }).catch(() => {
      setOverlays((prev) => {
        const next = new Map(prev);
        next.delete(id);
        return next;
      });
    });
  };

  const handleDelete = async (id: string) => {
    setOverlays((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Map(prev);
      next.delete(id);
      return next;
    });

    await onDelete(id);
  };

  const handleUpdateColor = (id: string, color: string) => {
    setOverlays((prev) => {
      const next = new Map(prev);
      const existingOverlay = next.get(id) ?? {};
      next.set(id, {
        ...existingOverlay,
        color,
      });
      return next;
    });

    void onUpdateColor(id, color);
  };

  const handleUpdateCategory = (id: string, category: string) => {
    setOverlays((prev) => {
      const next = new Map(prev);
      const existingOverlay = next.get(id) ?? {};
      next.set(id, { ...existingOverlay, category });
      return next;
    });

    void onUpdateCategory?.(id, category);
  };

  const handleRename = (id: string, name: string) => {
    setOverlays((prev) => {
      const next = new Map(prev);
      const existingOverlay = next.get(id) ?? {};
      next.set(id, { ...existingOverlay, name });
      return next;
    });

    void onRename?.(id, name);
  };

  return (
    <Dialog open={resolvedOpen} onOpenChange={handleOpenChange}>
      {!hideTrigger && (children ? (
        <DialogTrigger className="w-full">
          {children}
        </DialogTrigger>
      ) : (
        <DialogTrigger
          aria-label={trigger.label}
          title={trigger.label}
          className={HEADER_ACTION}
        >
          <TriggerIcon className="size-[17px]" aria-hidden />
          <span className="max-xl:hidden">{trigger.label}</span>
        </DialogTrigger>
      ))}
      <DialogContent className="grid max-h-[88dvh] grid-rows-[auto_minmax(0,1fr)] gap-5 sm:max-h-[80vh] sm:max-w-md">
        <form onSubmit={handleAdd} className="min-w-0">
          <FormHead mark={TriggerIcon} tint={getDotClass(newColor)} title={<DialogTitle className={FORM_TITLE}>{title}</DialogTitle>}>
            <div className="flex items-center gap-3">
              <input
                autoFocus
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                aria-label={createLabel}
                placeholder={placeholder}
                maxLength={30}
                className={FORM_HEADLINE}
              />
              <Button type="submit" disabled={!newName.trim()} className="font-heading font-bold max-sm:h-11">
                <Plus aria-hidden />
                Add
              </Button>
            </div>
          </FormHead>

          <ColorSwatches
            size="lg"
            className="-mx-1.5 mt-3"
            colors={colors}
            value={newColor}
            onChange={setNewColor}
            getDotClass={getDotClass}
            itemTypeLabel={itemTypeLabel}
          />

          {categoryOptions && (
            <div className="mt-2 flex items-center justify-between gap-3">
              <span className="text-sm">Kind</span>
              <Select value={newCategory} onValueChange={(v: string | null) => v && setNewCategory(v)}>
                <SelectTrigger size="sm" aria-label={`Kind of the new ${itemTypeLabel}`} className="w-auto gap-1.5 bg-field">
                  <span>{categoryOptions.find((o) => o.value === newCategory)?.label ?? newCategory}</span>
                </SelectTrigger>
                <SelectContent>
                  {categoryOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </form>

        <div className="flex min-h-0 min-w-0 flex-col">
          <SectionLabel count={visibleItems.length} className="mb-1.5">{existingLabel}</SectionLabel>
          <div className="-mx-2 min-h-24 flex-1 overflow-y-auto overscroll-contain px-2">
            {visibleItems.length === 0 ? (
              <p className="py-6 text-center font-serif text-base text-muted-foreground">{emptyLabel}</p>
            ) : (
              visibleItems.map((item) => (
                <ItemRow
                  key={item.id}
                  item={item}
                  itemTypeLabel={itemTypeLabel}
                  deleteNote={deleteNote}
                  colors={colors}
                  getDotClass={getDotClass}
                  getItemClass={getItemClass}
                  onDelete={handleDelete}
                  onUpdateColor={handleUpdateColor}
                  onRename={onRename ? handleRename : undefined}
                  categoryOptions={categoryOptions}
                  onUpdateCategory={onUpdateCategory ? handleUpdateCategory : undefined}
                />
              ))
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
