"use client";

import { useState } from "react";
import { Link2 } from "lucide-react";

import { SectionLabel } from "@/components/shell/SectionLabel";
import { useToast } from "@/components/toast/ToastProvider";
import { useUnlinkedMentions } from "@/hooks/use-unlinked-mentions";
import { linkNoteMention, unlinkNoteMention } from "@/lib/notes/notes";
import { logger } from "@/lib/shared/logger";

import { LinkedRow } from "./LinkedRow";
import { getPageDescription } from "./utils";

/** How many show before it asks. */
const SHOWN = 5;

/** The notes that write this one's title without linking it, each with a button that links it. */
export function NoteMentions({ pageId, title, onOpenPage }: { pageId: string; title: string; onOpenPage: (pageId: string) => void }) {
  const mentions = useUnlinkedMentions(pageId, title);
  const { toast } = useToast();
  const [showAll, setShowAll] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  if (mentions.length === 0) return null;

  const link = async (blockId: string, noteTitle: string) => {
    setBusyId(blockId);
    try {
      const change = await linkNoteMention(blockId, { id: pageId, title });
      if (!change) return;
      toast({
        kind: "done",
        message: `Linked in ${noteTitle}`,
        actionLabel: "Undo",
        onAction: () => void unlinkNoteMention(blockId, change).catch((error) => logger.error("Failed to undo linking a mention", error)),
      });
    } catch (error) {
      logger.error("Failed to link a mention", error);
      toast({ kind: "failed", message: "Couldn't link it. Try again." });
    } finally {
      setBusyId(null);
    }
  };

  const shown = showAll ? mentions : mentions.slice(0, SHOWN);
  return (
    <section>
      <SectionLabel app="notes" count={mentions.length} className="mt-7 mb-3">Mentioned, not linked</SectionLabel>
      <div className="rounded-[18px] border border-border bg-card px-3.5">
        {shown.map((mention) => {
          const name = mention.page_title || "Untitled note";
          return (
            <div key={mention.block_id} className="flex items-start gap-2 border-t border-border first:border-t-0">
              <LinkedRow kind="note" label={name} snippet={getPageDescription(null, mention.content)} highlight={title} onOpen={() => onOpenPage(mention.page_id)} />
              {mention.locked ? null : (
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void link(mention.block_id, name)}
                  aria-label={`Link this note in ${name}`}
                  className="mt-[7px] -mr-2 flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-app outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                >
                  <Link2 className="size-4" aria-hidden />
                  Link
                </button>
              )}
            </div>
          );
        })}
        {mentions.length > shown.length ? (
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="h-11 w-full border-t border-border text-left text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            Show all {mentions.length}
          </button>
        ) : null}
      </div>
    </section>
  );
}
