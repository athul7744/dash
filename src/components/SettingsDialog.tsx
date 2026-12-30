"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@powersync/react";
import { useTheme } from "next-themes";
import {
  Bell,
  DatabaseZap,
  Download,
  ChevronRight,
  Undo2,
  LogOut,
  Mail,
  Monitor,
  Moon,
  RefreshCw,
  Sun,
  Loader2,
  Shapes,
  Trash2,
  Waves,
  type LucideIcon,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatRelativeTime } from "@/lib/shared/utils";
import { ROW, ROW_ACTION, RowAction, Rows, RowText, SettingsSection } from "@/components/settings/rows";
import { LogsSection } from "@/components/settings/LogsSection";
import { RejectedUploadsRow } from "@/components/settings/RejectedUploads";
import { ResetLocalDataDialog } from "@/components/ResetLocalDataDialog";
import { useToast } from "@/components/toast/ToastProvider";
import { applyUpdate, checkForUpdate } from "@/lib/shared/app-update";
import {
  LAST_IMPORT_BATCH_QUERY,
  toImportBatchSummary,
  undoImportBatch,
  type LastImportBatchRow,
} from "@/lib/notes/import/undo-import";
import { useDrift } from "@/hooks/use-drift";
import { useDisplayFont } from "@/hooks/use-display-font";
import { DISPLAY_FONTS } from "@/lib/shared/display-font";
import { createClient } from "@/lib/supabase/client";
import {
  getPushSubscriptionState,
  subscribeToPush,
  unsubscribeFromPush,
  type PushState,
} from "@/lib/shared/notifications";
import { cn } from "@/lib/shared/utils";
import { clearRememberedQueries } from "@/hooks/use-cached-query";
import { useStarters } from "@/hooks/use-starters";
import { logger } from "@/lib/shared/logger";
import { addStarters } from "@/lib/tracker/starters";

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Opens the Logseq importer. Omitted where no host mounts it. */
  onImportLogseq?: () => void;
}

/** Settings: a sheet on a phone, a centered dialog on a desktop, in groups. */
export function SettingsDialog({ open, onOpenChange, onImportLogseq }: SettingsDialogProps) {
  const onClose = () => onOpenChange(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Only the groups scroll, so the title, the handle and Close stay put. */}
      <DialogContent className="grid-rows-[auto_minmax(0,1fr)] max-sm:overflow-hidden max-sm:pb-0 sm:max-h-[min(85dvh,46rem)] sm:max-w-lg">
        <div>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription className="sr-only">
            Manage your account, appearance, notifications, and app data.
          </DialogDescription>
        </div>
        <div className="-mx-1 flex min-h-0 flex-col gap-6 overflow-y-auto overscroll-contain px-1 pb-1 max-sm:pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)]">
          <AppearanceSection />
          <DisplayFontSection />
          <NotificationsSection open={open} />
          <MotionSection />
          <DataSection onClose={onClose} onImportLogseq={onImportLogseq} />
          <LogsSection />
          <AccountSection onClose={onClose} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── Account ──────────────────────────────────────────────────────────────────

function AccountSection({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    createClient()
      .auth.getSession()
      .then(({ data }) => {
        if (active) setEmail(data.session?.user.email ?? null);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = async () => {
    await createClient().auth.signOut();
    // Nothing of this account's should be on screen for the next one.
    clearRememberedQueries();
    onClose();
    router.push("/login");
    router.refresh();
  };

  return (
    <SettingsSection title="Account">
      <Rows>
        <div className={ROW}>
          <RowText icon={Mail} label={email ?? "—"} />
        </div>
        <RowAction icon={LogOut} label="Sign out" danger onClick={() => void handleLogout()} />
      </Rows>
    </SettingsSection>
  );
}

// ── Appearance ───────────────────────────────────────────────────────────────

const THEME_OPTIONS: { value: string; label: string; icon: LucideIcon }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

function AppearanceSection() {
  const { theme, setTheme } = useTheme();

  return (
    <SettingsSection title="Appearance">
      <div role="group" aria-label="Theme" className="flex gap-2">
        {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
          const active = theme === value;
          return (
            <button
              key={value}
              type="button"
              onClick={() => setTheme(value)}
              className={cn(
                "inline-flex h-[46px] flex-1 items-center justify-center gap-2 rounded-full font-heading text-[15px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring sm:h-10",
                active ? "bg-foreground text-background" : "bg-muted hover:bg-accent"
              )}
              aria-pressed={active}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </button>
          );
        })}
      </div>
    </SettingsSection>
  );
}

// ── Display font ───────────────────────────────────────────────────────────────

function DisplayFontSection() {
  const { font, setFont } = useDisplayFont();

  return (
    <SettingsSection title="Display font">
      <div role="group" aria-label="Display font" className="grid grid-cols-2 gap-2.5">
        {DISPLAY_FONTS.map(({ value, label, cssVar }) => {
          const active = font === value;
          return (
            <button
              key={value}
              type="button"
              onClick={() => setFont(value)}
              className={cn(
                "rounded-2xl border-2 bg-card px-4 py-3.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                active ? "border-app" : "border-border hover:border-foreground/25"
              )}
              aria-pressed={active}
              aria-label={label}
            >
              <span className="block text-[27px] leading-[1.15] font-bold" style={{ fontFamily: cssVar }}>
                Dash<span className="text-app">.</span>
              </span>
              <span className="block truncate text-[13px] text-muted-foreground">{label}</span>
            </button>
          );
        })}
      </div>
    </SettingsSection>
  );
}

// ── Notifications ────────────────────────────────────────────────────────────

function NotificationsSection({ open }: { open: boolean }) {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  // Read the current subscription state whenever the panel opens.
  useEffect(() => {
    if (!open) return;
    let active = true;
    getPushSubscriptionState().then((s) => {
      if (active) setState(s);
    });
    return () => {
      active = false;
    };
  }, [open]);

  const handleToggle = async (next: boolean) => {
    setBusy(true);
    try {
      if (next) {
        await subscribeToPush();
      } else {
        await unsubscribeFromPush();
      }
      setState(await getPushSubscriptionState());
    } finally {
      setBusy(false);
    }
  };

  const unsupported = state === "unsupported";
  const denied = state === "denied";
  const checked = state === "subscribed";

  let hint = "Tracker reminders and daily task summaries.";
  if (unsupported) hint = "Not supported in this browser.";
  else if (denied) hint = "Blocked. Turn notifications on in your browser settings.";

  return (
    <SettingsSection title="Notifications">
      <Rows>
        <div className={ROW}>
          <RowText icon={Bell} label="Push notifications" hint={hint} />
          {busy && <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />}
          <Switch
            aria-label="Push notifications"
            checked={checked}
            onCheckedChange={handleToggle}
            disabled={busy || unsupported || denied || state === null}
          />
        </div>
      </Rows>
    </SettingsSection>
  );
}

// ── Motion ───────────────────────────────────────────────────────────────────

function MotionSection() {
  const { on, setOn } = useDrift();

  return (
    <SettingsSection title="Motion">
      <Rows>
        <div className={ROW}>
          <RowText icon={Waves} label="Moving background" hint="Color that moves behind Dash, Search, and the top of Quotes and Bookmarks." />
          <Switch aria-label="Moving background" checked={on} onCheckedChange={setOn} />
        </div>
      </Rows>
    </SettingsSection>
  );
}

// ── Data ─────────────────────────────────────────────────────────────────────

function DataSection({ onClose, onImportLogseq }: { onClose: () => void; onImportLogseq?: () => void }) {
  const [showReset, setShowReset] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [adding, setAdding] = useState(false);
  const { toast } = useToast();
  const starters = useStarters();
  const noStartersLeft = starters.missing.activities.length + starters.missing.moods.length === 0;

  const addStarterSet = async () => {
    setAdding(true);
    try {
      const added = await addStarters();
      const parts = [
        added.activities ? `${added.activities} ${added.activities === 1 ? "activity" : "activities"}` : "",
        added.moods ? `${added.moods} ${added.moods === 1 ? "mood" : "moods"}` : "",
      ].filter(Boolean);
      toast({ message: parts.length ? `Added ${parts.join(" and ")}.` : "You have all of them." });
    } catch (error) {
      logger.error("Adding starters failed:", error);
      toast({ kind: "failed", message: "Couldn't add them. Nothing changed." });
    } finally {
      setAdding(false);
    }
  };

  // An installed app has no reload gesture, so this is the deliberate way to
  // pull in a deployment. Applying reloads the page, so nothing follows it.
  const checkUpdate = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      if (await checkForUpdate()) {
        await applyUpdate();
        return;
      }
      toast({ message: "You're on the latest version." });
    } finally {
      setCheckingUpdate(false);
    }
  };

  // Mounted only while Settings is open, so this doesn't run app-wide.
  const { data: batchRows = [] } = useQuery<LastImportBatchRow>(LAST_IMPORT_BATCH_QUERY);
  const lastImport = toImportBatchSummary(batchRows[0]);

  const undoLastImport = async () => {
    if (!lastImport || undoing) return;
    setUndoing(true);
    try {
      await undoImportBatch(lastImport.batchId);
    } finally {
      setUndoing(false);
    }
  };

  return (
    <SettingsSection title="Data">
      <Rows>
        <RejectedUploadsRow />
        <RowAction icon={RefreshCw} busy={checkingUpdate} label={checkingUpdate ? "Checking…" : "Check for updates"} onClick={() => void checkUpdate()} />
        <RowAction
          icon={Shapes}
          busy={adding}
          disabled={!starters.ready || noStartersLeft}
          label="Add starter activities and moods"
          hint={!starters.ready ? "Available after the first sync." : noStartersLeft ? "You have all of them." : "Adds only the ones you don't have."}
          onClick={() => void addStarterSet()}
        />
        {onImportLogseq ? (
          <RowAction
            icon={Download}
            label="Import from Logseq"
            onClick={() => {
              // Settings gets out of the way — the importer is a full-width,
              // multi-step dialog of its own. It's mounted a level up so closing
              // this one can't unmount it mid-import.
              onClose();
              onImportLogseq();
            }}
          />
        ) : null}
        {lastImport ? (
          <RowAction
            icon={Undo2}
            busy={undoing}
            label={undoing ? "Undoing…" : "Undo last import"}
            hint={`${lastImport.pageCount} ${lastImport.pageCount === 1 ? "note or day" : "notes and days"}${
              lastImport.importedAt ? `, ${formatRelativeTime(new Date(lastImport.importedAt))}` : ""
            }. Notes go to the Trash.`}
            title="Notes go to the Trash, where any can be restored. Journal days lose only what the import added."
            onClick={() => void undoLastImport()}
          />
        ) : null}
        <Link href="/trash" onClick={onClose} className={ROW_ACTION}>
          <RowText icon={Trash2} label="Trash" />
          <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
        </Link>
        {/* Last, red, and labelled with what it costs: everything above is
            reversible, and this throws away anything not yet synced. */}
        <RowAction
          icon={DatabaseZap}
          danger
          label="Reset local data"
          hint="Deletes this device's copy and downloads everything again. Unsynced changes are lost."
          onClick={() => setShowReset(true)}
        />
      </Rows>
      <ResetLocalDataDialog open={showReset} onOpenChange={setShowReset} onConfirmed={onClose} />
    </SettingsSection>
  );
}
