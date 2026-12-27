"use client";

import { useMemo, useRef, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";

import { AppHeader } from "@/components/AppHeader";
import { EmptyState } from "@/components/shell/EmptyState";
import { EntityTile } from "@/components/shell/EntityTile";
import { SectionLabel } from "@/components/shell/SectionLabel";
import { useToast } from "@/components/toast/ToastProvider";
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
import { Skeleton, SkeletonWave } from "@/components/ui/skeleton";
import { useTrashedItems, type TrashedItem } from "@/hooks/use-trash";
import { stripRefs } from "@/lib/links/tokens";
import { getApp } from "@/lib/shared/apps";
import { trashApp } from "@/lib/shared/destinations";
import { purgeEntities, restoreEntities, restoreEntity } from "@/lib/shared/trash";
import { short } from "@/hooks/use-trash-action";
import { cn, formatRelativeTime } from "@/lib/shared/utils";

const TOOL =
  "inline-flex h-11 items-center gap-1.5 rounded-full px-2.5 text-[15px] font-medium outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:h-9 sm:px-3 sm:text-sm";
const RED = "text-red-700 hover:bg-destructive/10 dark:text-red-300";

const count = (n: number) => `${n} item${n === 1 ? "" : "s"}`;
/** A stored label can carry `[[ ]]` links; a name in a list is just the words. */
const nameOf = (item: TrashedItem) => stripRefs(item.label) || "Untitled";
const AGES = [
  { label: "Today", days: 1 },
  { label: "This week", days: 7 },
  { label: "This month", days: 30 },
  { label: "Earlier", days: Infinity },
];

const ROW = "flex min-h-[66px] items-center gap-3 border-t border-border py-1.5 first:border-t-0";
const LIST = "overflow-hidden rounded-[18px] border border-border bg-card pr-1.5 pl-3.5";

function TrashRow({
  item,
  selecting,
  checked,
  onToggle,
  onRestore,
  onDelete,
}: {
  item: TrashedItem;
  selecting: boolean;
  checked: boolean;
  onToggle: () => void;
  onRestore: () => void;
  onDelete: () => void;
}) {
  const app = getApp(`${item.kind}s`);
  const name = nameOf(item);

  const body = (
    <>
      {selecting ? (
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
          aria-label={`Select ${name}`}
          className="size-5 shrink-0 accent-app"
        />
      ) : null}
      <EntityTile app={app.id} icon={app.icon} size={36} />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-base leading-snug font-medium break-words sm:line-clamp-1">{name}</p>
        <p className="text-[13px] text-muted-foreground">
          {item.kind.charAt(0).toUpperCase() + item.kind.slice(1)}
          {item.updatedAt ? `, ${formatRelativeTime(new Date(item.updatedAt))}` : ""}
        </p>
      </div>
    </>
  );

  // While selecting, the row is one big tap target and the per-row actions are
  // gone: choosing and acting on a single item are different jobs, and a button
  // inside a label fires the label too.
  if (selecting) return <label className={cn(ROW, "cursor-pointer pr-2")}>{body}</label>;

  return (
    <div className={ROW}>
      {body}
      <div className="flex shrink-0 items-center">
        <button
          type="button"
          onClick={onRestore}
          aria-label={`Restore ${name}`}
          className="inline-flex h-11 items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold text-emerald-700 outline-none transition-colors hover:bg-emerald-500/10 focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:px-3 dark:text-emerald-400"
        >
          <RotateCcw className="size-4" aria-hidden />
          Restore
        </button>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete ${name} permanently`}
          title="Delete permanently"
          className="grid size-11 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring sm:size-9"
        >
          <Trash2 className="size-[18px]" aria-hidden />
        </button>
      </div>
    </div>
  );
}

function TrashSkeleton() {
  return (
    <>
      <div className="mb-3 flex h-11 items-center sm:h-9">
        <Skeleton className="h-4 w-20" />
      </div>
      <Skeleton className="mb-2.5 h-4 w-24" />
      <SkeletonWave className={LIST}>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className={ROW}>
            <Skeleton className="size-9 shrink-0 rounded-[10px]" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3 w-28" />
            </div>
            <Skeleton className="mr-3 h-4 w-28 rounded-full" />
          </div>
        ))}
      </SkeletonWave>
    </>
  );
}

/** What a confirmation asks about, listed when it opens: it deletes what it counted. */
interface DeleteRequest {
  scope: "all" | "selected" | "one";
  items: TrashedItem[];
}

const DELETE_TITLE: Record<DeleteRequest["scope"], string> = {
  all: "Delete all items?",
  selected: "Delete selected items?",
  one: "Delete this for good?",
};

export default function TrashPage() {
  const { items, isLoading } = useTrashedItems();
  const { toast } = useToast();
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  // Kept after the dialog closes, so its words hold still while it fades out.
  const [request, setRequest] = useState<DeleteRequest | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState<"restore" | "delete" | null>(null);
  const deleting = useRef(false);

  // Read the selection off the live list, so an item restored or purged from
  // another device drops out of it rather than being acted on twice.
  const selected = useMemo(() => items.filter((item) => selectedIds.has(item.id)), [items, selectedIds]);
  const groups = useMemo(() => {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const ages = AGES.map(({ label }) => ({ label, items: [] as TrashedItem[] }));
    for (const item of items) {
      const at = item.updatedAt ? new Date(item.updatedAt).getTime() : 0;
      ages[AGES.findIndex(({ days }) => at >= midnight - (days - 1) * 86_400_000)].items.push(item);
    }
    return ages.filter((age) => age.items.length > 0);
  }, [items]);

  const stopSelecting = () => {
    setSelecting(false);
    setSelectedIds(new Set());
  };

  const toggle = (id: string) =>
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const runRestore = async (list: TrashedItem[]) => {
    setBusy("restore");
    try {
      // A snapshot: the reactive list empties underneath as each one lands.
      await restoreEntities([...list]);
      toast({ message: `Restored ${count(list.length)}` });
      stopSelecting();
    } finally {
      setBusy(null);
    }
  };

  const restoreOne = (item: TrashedItem) => {
    void restoreEntity(item.kind, item.id);
    toast({ message: `Restored “${short(nameOf(item))}”` });
  };

  const askDelete = (scope: DeleteRequest["scope"], list: TrashedItem[]) => {
    setRequest({ scope, items: [...list] });
    setConfirmOpen(true);
  };

  const runDelete = async () => {
    if (!confirmOpen || !request || deleting.current) return;
    deleting.current = true;
    setBusy("delete");
    try {
      // Anything restored elsewhere since the question was asked is no longer ours to delete.
      const inTrash = new Set(items.map((item) => item.id));
      await purgeEntities(request.items.filter((item) => inTrash.has(item.id)));
      stopSelecting();
    } finally {
      deleting.current = false;
      setBusy(null);
      setConfirmOpen(false);
    }
  };

  const allSelected = selected.length === items.length;

  return (
    <>
      <AppHeader app={trashApp} back="/" />

      <div className="skeleton-settle-in mx-auto max-w-3xl px-[var(--app-gutter-x)] pt-3 pb-[calc(var(--app-bar-top)+2.5rem)] sm:pt-7 sm:pb-16">
        {isLoading ? (
          <TrashSkeleton />
        ) : items.length === 0 ? (
          <EmptyState className="mt-2 min-h-52 sm:mt-0">Nothing in the trash.</EmptyState>
        ) : (
          <>
            {/* One toolbar for every width: these are the page's own actions, so
                they sit on it rather than in a menu. */}
            <div className="mb-3 flex min-h-11 flex-wrap items-center justify-between gap-x-2">
              <span className="font-serif text-base text-muted-foreground">
                {selecting ? `${selected.length} of ${items.length} selected` : count(items.length)}
              </span>

              <div className="-mr-2.5 flex flex-wrap items-center">
                {selecting ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setSelectedIds(allSelected ? new Set() : new Set(items.map((item) => item.id)))}
                      className={TOOL}
                    >
                      {allSelected ? "Select none" : "Select all"}
                    </button>
                    <button type="button" disabled={selected.length === 0 || busy !== null} onClick={() => void runRestore(selected)} className={TOOL}>
                      {busy === "restore" ? "Restoring…" : "Restore"}
                    </button>
                    <button type="button" disabled={selected.length === 0 || busy !== null} onClick={() => askDelete("selected", selected)} className={cn(TOOL, RED)}>
                      Delete
                    </button>
                    <button type="button" disabled={busy !== null} onClick={stopSelecting} className={TOOL}>
                      Done
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={() => setSelecting(true)} className={TOOL}>
                      Select
                    </button>
                    <button type="button" disabled={busy !== null} onClick={() => void runRestore(items)} className={TOOL}>
                      {busy === "restore" ? "Restoring…" : "Restore all"}
                    </button>
                    <button type="button" disabled={busy !== null} onClick={() => askDelete("all", items)} className={cn(TOOL, RED)}>
                      Delete all
                    </button>
                  </>
                )}
              </div>
            </div>

            {groups.map((group) => (
              <section key={group.label} className="mb-6 last:mb-0">
                <SectionLabel count={group.items.length} className="mb-2.5">
                  {group.label}
                </SectionLabel>
                <div className={LIST}>
                  {group.items.map((item) => (
                    <TrashRow
                      key={item.id}
                      item={item}
                      selecting={selecting}
                      checked={selectedIds.has(item.id)}
                      onToggle={() => toggle(item.id)}
                      onRestore={() => restoreOne(item)}
                      onDelete={() => askDelete("one", [item])}
                    />
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
      </div>

      {/* Controlled and rendered here rather than under a trigger, so one dialog
          serves everything, the selection and a single row. */}
      <AlertDialog open={confirmOpen} onOpenChange={(next) => !next && setConfirmOpen(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{request ? DELETE_TITLE[request.scope] : null}</AlertDialogTitle>
            <AlertDialogDescription>
              {request?.scope === "one"
                ? `“${short(nameOf(request.items[0]))}” can't be restored after this.`
                : request
                  ? `This deletes ${count(request.items.length)} for good. ${request.items.length === 1 ? "It" : "They"} can't be restored after this.`
                  : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy === "delete"}>Cancel</AlertDialogCancel>
            <AlertDialogAction destructive onClick={() => void runDelete()} disabled={busy === "delete"}>
              {busy === "delete" ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
