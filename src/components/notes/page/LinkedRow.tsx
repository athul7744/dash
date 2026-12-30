"use client";

import { EntityTile } from "@/components/shell/EntityTile";
import { REF_KIND_APP, REF_KIND_ICON, type RefKind } from "@/lib/links/tokens";

/** Something that names this note: what it is, and the words around the name. */
export function LinkedRow({
  kind,
  label,
  trailing,
  snippet,
  highlight,
  onOpen,
}: {
  kind: RefKind;
  label: string;
  trailing?: string | null;
  snippet?: string | null;
  highlight?: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-full items-start gap-3 border-t border-border py-3 text-left outline-none first:border-t-0 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <EntityTile app={REF_KIND_APP[kind]} icon={REF_KIND_ICON[kind]} size={32} />
      <span className="min-w-0 flex-1 self-center">
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-[15px] font-semibold group-hover:underline">{label}</span>
          {trailing ? <span className="shrink-0 text-[13px] text-muted-foreground">{trailing}</span> : null}
        </span>
        {snippet ? (
          <span className="mt-0.5 line-clamp-2 font-serif text-[15px] leading-[1.45] text-muted-foreground">
            <Highlighted text={snippet} term={highlight} />
          </span>
        ) : null}
      </span>
    </button>
  );
}

/** The snippet with this note's own name picked out, so the link is easy to find in it. */
function Highlighted({ text, term }: { text: string; term?: string }) {
  const at = term ? text.toLocaleLowerCase().indexOf(term.toLocaleLowerCase()) : -1;
  if (!term || at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <span className="text-app">{text.slice(at, at + term.length)}</span>
      {text.slice(at + term.length)}
    </>
  );
}
