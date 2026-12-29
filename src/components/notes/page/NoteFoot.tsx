"use client";

import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Download, File as FileIcon, Plus, Trash2 } from "lucide-react";

import { OccurrenceLog } from "@/components/events/OccurrenceLog";
import { dispatchOpenEntity } from "@/components/links/EntityRefNode";
import { LocalGraphPanel } from "@/components/notes/graph/LocalGraphPanel";
import { EntityTile } from "@/components/shell/EntityTile";
import { SectionLabel } from "@/components/shell/SectionLabel";
import { useAttachmentUrl } from "@/hooks/use-attachment-url";
import { useOccurrences } from "@/hooks/use-events";
import type { useBacklinks } from "@/hooks/use-links";
import type { LinkedNoteReferenceRow, NoteAttachmentRow } from "@/hooks/use-notes";
import { REF_KIND_APP, REF_KIND_ICON, type RefKind } from "@/lib/links/tokens";
import { readPageBanner, writePageBanner } from "@/lib/notes/banner";
import { nearScreen } from "@/lib/shared/near-screen";
import { formatRelativeTime } from "@/lib/shared/utils";
import { attachFile, deleteAttachment, MAX_ATTACHMENT_BYTES } from "@/lib/storage/attachments";

import { LINKED_FROM_ID } from "./NoteOutline";
import { attachmentLabel, getPageDescription } from "./utils";

/** How many notes "Linked from" lists before it asks. */
const LINKED_SHOWN = 8;

export type NoteFootProps = {
  pageId: string;
  title: string;
  pageProperties: Record<string, unknown>;
  /** The notes that link here, with the words around each link. */
  linkedReferences: LinkedNoteReferenceRow[];
  /** What links here from the other apps. */
  linkedItems: ReturnType<typeof useBacklinks>;
  attachments: NoteAttachmentRow[];
  isLoadingAttachments: boolean;
  createdAt: string | null;
  blockCount: number;
  onOpenPage: (pageId: string) => void;
};

/**
 * What surrounds a note, under its last line: what links to it, its place in the
 * graph, its files, and what was logged against it. A section with nothing to
 * show isn't there, except the way to add a file.
 */
export const NoteFoot = memo(function NoteFoot({ pageId, title, pageProperties, linkedReferences, linkedItems, attachments, isLoadingAttachments, createdAt, blockCount, onOpenPage }: NoteFootProps) {
  return (
    <footer aria-label="About this note" className="not-in-picture mt-9 border-t border-border">
      <LinkedFromSection pageId={pageId} title={title} references={linkedReferences} items={linkedItems} onOpenPage={onOpenPage} />
      <FilesSection pageId={pageId} pageProperties={pageProperties} attachments={attachments} isLoading={isLoadingAttachments} />
      <LoggedHereSection pageId={pageId} />
      <p className="mt-5 text-[13px] text-muted-foreground">
        {createdAt ? `Created ${createdAt}. ` : null}
        {blockCount} {blockCount === 1 ? "block" : "blocks"}.
      </p>
    </footer>
  );
});

// ─── Linked from ─────────────────────────────────────────────────────────────

function LinkedFromSection({ pageId, title, references, items, onOpenPage }: { pageId: string; title: string; references: LinkedNoteReferenceRow[]; items: NoteFootProps["linkedItems"]; onOpenPage: (pageId: string) => void }) {
  const [showAll, setShowAll] = useState(false);
  const count = references.length + items.length;
  const shown = showAll ? references : references.slice(0, LINKED_SHOWN);

  return (
    <section id={LINKED_FROM_ID} className="scroll-mt-4">
      {count > 0 ? <SectionLabel app="notes" count={count} className="mt-7 mb-3">Linked from</SectionLabel> : null}
      {/* Side by side on a desktop; whichever is alone takes the full width. */}
      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-start">
        {count > 0 ? (
          <div className="min-w-0 flex-1 rounded-[18px] border border-border bg-card px-3.5">
            {shown.map((reference) => (
              <LinkedRow
                key={`${reference.source_block_id}-${reference.source_page_id}`}
                kind="note"
                label={reference.source_page_title || "Untitled note"}
                trailing={reference.source_block_updated_at ? formatRelativeTime(new Date(reference.source_block_updated_at)) : null}
                snippet={getPageDescription(null, reference.source_block_content) ?? getPageDescription(reference.source_page_properties, null)}
                highlight={title}
                onOpen={() => onOpenPage(reference.source_page_id)}
              />
            ))}
            {items.map((item) => (
              <LinkedRow key={`${item.kind}:${item.id}`} kind={item.kind} label={item.label} onOpen={() => dispatchOpenEntity(item.kind, item.id)} />
            ))}
            {references.length > shown.length ? (
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="h-11 w-full border-t border-border text-left text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                Show all {count}
              </button>
            ) : null}
          </div>
        ) : null}
        <WhenNear className="empty:hidden min-w-0 lg:flex-1">
          <LocalGraphPanel pageId={pageId} onNavigateToPage={onOpenPage} />
        </WhenNear>
      </div>
    </section>
  );
}

function LinkedRow({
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

/**
 * Builds its children only once they are close to being seen. The graph reads
 * every link in the vault, which opening a note shouldn't wait for.
 */
function WhenNear({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (near || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      nearScreen(300),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [near]);

  return near ? <div className={className}>{children}</div> : <div ref={ref} aria-hidden className="h-px" />;
}

// ─── Files ───────────────────────────────────────────────────────────────────

function FilesSection({ pageId, pageProperties, attachments, isLoading }: { pageId: string; pageProperties: Record<string, unknown>; attachments: NoteAttachmentRow[]; isLoading: boolean }) {
  const banner = readPageBanner(pageProperties);
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addFiles = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    if (files.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      for (const file of files) {
        try {
          await attachFile(file, { pageId });
        } catch {
          setError(`Couldn't add "${file.name}". Files can be up to ${Math.round(MAX_ATTACHMENT_BYTES / 1024 / 1024)} MB, images or documents only.`);
        }
      }
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <section>
      {attachments.length > 0 ? (
        <>
          <SectionLabel count={attachments.length} className="mt-7 mb-3">Files</SectionLabel>
          <ul className="rounded-[18px] border border-border bg-card px-3.5">
            {attachments.map((attachment) => (
              <FileRow
                key={attachment.id}
                attachment={attachment}
                isBanner={attachment.id === banner?.attachmentId}
                onDelete={() => {
                  void deleteAttachment(attachment);
                  // Otherwise the page keeps pointing at a file that is gone.
                  if (attachment.id === banner?.attachmentId) writePageBanner(pageId, null);
                }}
              />
            ))}
          </ul>
        </>
      ) : null}
      <input ref={inputRef} type="file" multiple className="hidden" onChange={(event) => void addFiles(event)} aria-label="Files to add" tabIndex={-1} />
      {!isLoading ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className={`flex h-11 items-center gap-2 rounded-md pr-3 text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 ${attachments.length > 0 ? "mt-1" : "mt-4"}`}
        >
          <Plus className="size-4" aria-hidden />
          {busy ? "Adding…" : "Add a file"}
        </button>
      ) : null}
      {error ? <p role="alert" className="mt-1 text-sm text-red-700 dark:text-red-300">{error}</p> : null}
    </section>
  );
}

function FileRow({ attachment, isBanner, onDelete }: { attachment: NoteAttachmentRow; isBanner: boolean; onDelete: () => void }) {
  const url = useAttachmentUrl(attachment);
  const isImage = (attachment.mime_type ?? "").startsWith("image/");
  const label = attachment.file_name || attachmentLabel(attachment.file_path);
  // A block owns its file: an inline image. Deleting the row here would leave a
  // broken image in the page, so it goes by deleting the image itself.
  const inline = !!attachment.block_id;
  const status = attachment.sync_state !== "synced" ? "Uploading…" : isBanner ? "Banner" : inline ? "In the note" : "Synced";
  const action = "grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:size-9";

  return (
    <li className="flex min-h-[54px] items-center gap-3 border-t border-border first:border-t-0">
      {isImage && url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-[34px] shrink-0 rounded-[9px] object-cover" />
      ) : (
        <span className="grid size-[34px] shrink-0 place-items-center rounded-[9px] bg-accent text-muted-foreground">
          <FileIcon className="size-[18px]" aria-hidden />
        </span>
      )}
      <span className="min-w-0 flex-1 truncate text-[15px] font-medium" title={label}>{label}</span>
      <span className="shrink-0 text-[13px] text-muted-foreground">{status}</span>
      <span className="-mr-2 flex">
        {url ? (
          <a href={url} target="_blank" rel="noreferrer" download={label} title="Open" aria-label={`Open ${label}`} className={`${action} hover:text-foreground`}>
            <Download className="size-[17px]" aria-hidden />
          </a>
        ) : null}
        {!inline ? (
          <button type="button" onClick={onDelete} title="Delete" aria-label={`Delete ${label}`} className={`${action} hover:text-red-700 dark:hover:text-red-300`}>
            <Trash2 className="size-[17px]" aria-hidden />
          </button>
        ) : null}
      </span>
    </li>
  );
}

// ─── Logged here ─────────────────────────────────────────────────────────────

function LoggedHereSection({ pageId }: { pageId: string }) {
  const { occurrences } = useOccurrences(useMemo(() => ({ thingId: pageId, limit: 1 }), [pageId]));
  if (occurrences.length === 0) return null;

  return (
    <section>
      <SectionLabel app="events" className="mt-7 mb-3">Logged here</SectionLabel>
      <div data-app="events" className="rounded-[18px] border border-border bg-card px-3.5 py-3">
        <OccurrenceLog subjectId={pageId} />
      </div>
    </section>
  );
}
