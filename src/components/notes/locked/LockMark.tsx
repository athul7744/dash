import { Lock } from "lucide-react";

import { isLocked, parsePageProperties } from "@/lib/notes/locked/content";

/** After a locked note's title in a list. */
export function LockMark({ page }: { page: { properties?: string | null } }) {
  if (!isLocked(parsePageProperties(page.properties ?? null))) return null;
  return <Lock role="img" aria-label="Locked" className="ml-1.5 inline size-[0.85em] shrink-0 align-[-0.08em] text-muted-foreground" />;
}
