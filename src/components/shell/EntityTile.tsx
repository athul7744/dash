import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/shared/utils";

/** An app's icon on its own tint: says at a glance which app an item belongs to. */
export function EntityTile({ app, icon: Icon, size = 34, className }: { app: string; icon: LucideIcon; size?: number; className?: string }) {
  return (
    <span
      data-app={app}
      aria-hidden
      className={cn("grid shrink-0 place-items-center rounded-[10px] bg-app/20 text-app", className)}
      style={{ width: size, height: size }}
    >
      <Icon style={{ width: size * 0.54, height: size * 0.54 }} />
    </span>
  );
}
