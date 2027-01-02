import type { ReactNode } from "react";
import { ChevronRight, Loader2, type LucideIcon } from "lucide-react";

import { SectionLabel } from "@/components/shell/SectionLabel";
import { cn } from "@/lib/shared/utils";

/** A group of rows. Without a `title` where its page holds nothing else. */
export function SettingsSection({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section>
      {title ? <SectionLabel app="tags" className="mb-2.5">{title}</SectionLabel> : null}
      {children}
    </section>
  );
}

/** A group's rows share one card, a hairline between them. */
export function Rows({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-border overflow-hidden rounded-[18px] border border-border bg-card">{children}</div>;
}

export const ROW = "flex min-h-14 w-full items-center gap-3.5 px-4 py-2 text-left text-base sm:min-h-12 sm:text-sm";
export const ROW_ACTION = `${ROW} outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:opacity-60`;

export function RowText({ icon: Icon, spin, label, hint }: { icon: LucideIcon; spin?: boolean; label: ReactNode; hint?: ReactNode }) {
  return (
    <>
      <Icon className={cn("size-[19px] shrink-0 opacity-70", spin && "animate-spin")} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{label}</span>
        {hint ? <span className="block text-[13px] leading-snug text-muted-foreground">{hint}</span> : null}
      </span>
    </>
  );
}

export function RowAction({ icon, busy, disabled, label, hint, danger, onClick, title }: { icon: LucideIcon; busy?: boolean; disabled?: boolean; label: string; hint?: ReactNode; danger?: boolean; onClick: () => void; title?: string }) {
  return (
    <button type="button" disabled={busy || disabled} onClick={onClick} title={title} className={cn(ROW_ACTION, danger && "text-red-700 dark:text-red-300")}>
      <RowText icon={busy ? Loader2 : icon} spin={busy} label={label} hint={hint} />
      <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
}
