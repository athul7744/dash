import { Flag, type LucideIcon } from "lucide-react";

import { REF_KIND_APP, REF_KIND_ICON, REF_KIND_LABEL, type RefKind } from "@/lib/links/tokens";
import type { TaggedKind } from "@/lib/tags/tagged-items";

/**
 * How each kind of tagged thing reads on the tag pages. All but one are the kinds
 * links already have; a highlight has none of its own, so it wears the Year page's
 * accent and is named for what it marks.
 */
export const TAGGED_KIND_LOOK: Record<TaggedKind, { label: string; app: string; icon: LucideIcon; refKind: RefKind }> = {
  note: look("note"),
  task: look("task"),
  bookmark: look("bookmark"),
  event: look("event"),
  quote: look("quote"),
  highlight: { label: "Days", app: "year", icon: Flag, refKind: "day" },
};

function look(kind: RefKind) {
  return { label: REF_KIND_LABEL[kind], app: REF_KIND_APP[kind], icon: REF_KIND_ICON[kind], refKind: kind };
}
