"use client";

import { useState } from "react";
import { Bookmark as BookmarkIcon } from "lucide-react";

import { useBookmarks } from "@/hooks/use-bookmarks";
import { bookmarkHost, looksLikeUrl } from "@/lib/bookmarks/bookmarks";

import { PickPrompt } from "./PickPrompt";

/** An address as it is compared: "https://www.a.com/b/" is "a.com/b". */
const plainAddress = (url: string) => url.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");

/** Which bookmark goes in the note: a new one, by its address, or one that is already in Bookmarks. */
export function BookmarkPrompt({ busy, onCreate, onPick }: { busy: boolean; onCreate: (url: string) => void; onPick: (bookmark: { id: string; title: string; url: string }) => void }) {
  const [text, setText] = useState("");
  const { bookmarks } = useBookmarks();
  const wanted = text.trim().toLocaleLowerCase();
  const address = plainAddress(text);
  // The newest first.
  const found = bookmarks
    .filter((bookmark) => bookmark.title.toLocaleLowerCase().includes(wanted) || (address && plainAddress(bookmark.url).includes(address)))
    .reverse()
    .map(({ id, title, url }) => ({ id, url, title: title || bookmarkHost({ url }), detail: { text: bookmarkHost({ url }) } }));
  const canCreate = looksLikeUrl(text.trim()) && !found.some((bookmark) => plainAddress(bookmark.url) === address);

  return (
    <PickPrompt
      text={text} onText={setText} canCreate={canCreate} items={found} onCreate={onCreate} onPick={onPick} busy={busy}
      icon={BookmarkIcon} app="Bookmarks" placeholder="Paste a link, or find a bookmark…" label="Bookmark to show in this note" inputMode="url"
    />
  );
}
