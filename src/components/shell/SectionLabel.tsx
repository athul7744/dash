import type { ReactNode } from "react";

import { cn } from "@/lib/shared/utils";

/**
 * Names one of a page's own sections. `app` is whose accent an action beside it
 * takes. A plain list of items takes `CollectionHeading` instead.
 */
export function SectionLabel({ children, app, count, action, className }: { children: ReactNode; app?: string; count?: number; action?: ReactNode; className?: string }) {
  return (
    <div data-app={app} className={cn("flex items-baseline gap-2", className)}>
      <h2 className="font-heading text-[17px] leading-tight font-bold text-foreground">{children}</h2>
      {count !== undefined ? <span className="text-[13px] text-muted-foreground tabular-nums">{count}</span> : null}
      {action ? <span className="ml-auto self-center">{action}</span> : null}
    </div>
  );
}
