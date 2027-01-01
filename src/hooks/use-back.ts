"use client";

import { useRouter } from "next/navigation";

/**
 * Goes back to where this screen was opened from, as the phone's own Back does. With
 * nothing of Dash behind it, such as one opened from a link, it goes to `to`.
 */
export function useBack(to: string): () => void {
  const router = useRouter();
  return () => {
    const { navigation } = window as { navigation?: { canGoBack: boolean } };
    if (navigation?.canGoBack ?? window.history.length > 1) router.back();
    else router.push(to);
  };
}
