"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Fires a page's own "create" handler once when reached via `?new=1` (the command
 * palette's "New <item>" commands and the installed app's shortcuts), then strips the param so a refresh
 * doesn't create a second one. Pass `ready` so it waits for the page to settle.
 */
export function useNewItemParam(onNew: () => void, ready: boolean): void {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const wantsNew = searchParams.get("new") === "1";
  const fired = useRef(false);

  useEffect(() => {
    // The page can stay mounted while the param comes back for another item.
    if (!wantsNew) fired.current = false;
    if (!ready || !wantsNew || fired.current) return;
    fired.current = true;
    onNew();
    // Not `router.replace`: a static export ignores it on a page that was loaded
    // with a query. The delay lets Next start watching `history` on a first load.
    setTimeout(() => window.history.replaceState(null, "", pathname), 0);
  }, [ready, wantsNew, pathname, onNew]);
}
