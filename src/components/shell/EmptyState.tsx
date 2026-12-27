import type { ReactNode } from "react";

import { cn } from "@/lib/shared/utils";

/** A list with nothing in it: one plain sentence on hatching, and a way out if there is one. */
export function EmptyState({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("hatch flex min-h-44 flex-col items-center justify-center gap-4 rounded-[18px] border border-border px-6 py-10 text-center", className)}>
      <p className="max-w-sm rounded-full bg-background px-3 py-1 font-serif text-[17px] text-muted-foreground">{children}</p>
      {action}
    </div>
  );
}
