"use client";

import { useEffect, useState } from "react";

import { hasPendingWrites } from "@/lib/shared/debounced-update";
import { useRelativeTimeTick } from "@/hooks/use-relative-time-tick";
import { formatTimestampLabel } from "@/components/notes/page/utils";

/** When the page was last edited, held still while its edits are being saved. */
export function useSettledTimestamp(
  selectedPage: { id: string; updated_at: string | null } | undefined | null,
): { relative: string; absolute: string } | null {
  const relativeTimeTick = useRelativeTimeTick(30000);
  const pageId = selectedPage?.id ?? null;
  const updatedAt = selectedPage?.updated_at ?? null;
  const [settled, setSettled] = useState(() => ({ pageId, relativeTimeTick, updatedAt, value: formatTimestampLabel(updatedAt) }));

  const isStale = settled.pageId !== pageId || settled.updatedAt !== updatedAt || settled.relativeTimeTick !== relativeTimeTick;
  if (isStale && (settled.pageId !== pageId || !hasPendingWrites())) {
    setSettled({ pageId, relativeTimeTick, updatedAt, value: formatTimestampLabel(updatedAt) });
  }

  useEffect(() => {
    if (!pageId || !hasPendingWrites()) return;
    const timer = window.setInterval(() => {
      if (hasPendingWrites()) return;
      window.clearInterval(timer);
      setSettled({ pageId, relativeTimeTick, updatedAt, value: formatTimestampLabel(updatedAt) });
    }, 240);
    return () => window.clearInterval(timer);
  }, [pageId, relativeTimeTick, updatedAt]);

  return settled.value;
}
