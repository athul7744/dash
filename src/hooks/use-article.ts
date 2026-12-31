"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { useCachedQuery } from "@/hooks/use-cached-query";
import { useCurrentUserId } from "@/hooks/use-current-user-id";
import { ARTICLE_BLOCK_TYPE, ARTICLES_KEY, articleId, parseArticle, saveArticle, savingArticles, type Article } from "@/lib/bookmarks/article";
import type { Bookmark } from "@/lib/bookmarks/bookmarks";
import { systemPageId } from "@/lib/notes/system-pages";

/**
 * A bookmark's saved article. One that was never saved is fetched when it is asked for,
 * once; `retry` fetches it again.
 *
 * `none`: the page has no article in it. `unreached`: nothing is saved and the page didn't answer.
 */
export function useArticle(bookmark: Pick<Bookmark, "id" | "url"> | null): {
  article: Article | null;
  status: "loading" | "ready" | "none" | "unreached";
  retry: () => void;
} {
  const { id = "", url = "" } = bookmark ?? {};
  const { data, isLoading } = useCachedQuery<{ content: string | null }>("SELECT content FROM blocks WHERE id = ?", [id ? articleId(id) : ""]);
  const saved = data.length > 0;
  const content = data[0]?.content;
  const article = useMemo(() => (saved ? parseArticle(content) : null), [saved, content]);
  /** The last fetch, for this bookmark only. A finished one stays, as its row takes a moment to be read. */
  const [attempt, setAttempt] = useState<{ id: string; state: "busy" | "done" | "failed" } | null>(null);
  const mine = attempt?.id === id ? attempt : null;

  const fetchIt = () =>
    void saveArticle(id, url)
      .catch(() => null)
      .then((words) => setAttempt({ id, state: words === null ? "failed" : "done" }));

  const wanted = id !== "" && !isLoading && !saved && !mine;
  useEffect(() => {
    if (wanted) fetchIt();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fetches what `wanted` was worked out from
  }, [wanted, id]);

  const status = article?.words ? "ready" : mine?.state === "failed" ? "unreached" : mine?.state === "busy" || !saved ? "loading" : "none";
  const retry = () => {
    setAttempt({ id, state: "busy" });
    fetchIt();
  };
  return { article, status, retry };
}

/** How many words each of these bookmarks has saved, for those that have any. */
export function useArticleWords(bookmarkIds: string[]): Map<string, number> {
  const key = bookmarkIds.join();
  const owners = useMemo(() => new Map(key ? key.split(",").map((id) => [articleId(id), id]) : []), [key]);
  const { data } = useCachedQuery<{ id: string; words: number | null }>(
    `SELECT id, json_extract(content, '$.words') AS words FROM blocks WHERE id IN (${[...owners].map(() => "?").join(",")})`,
    [...owners.keys()],
  );
  return useMemo(() => new Map(data.flatMap(({ id, words }) => (words && owners.has(id) ? [[owners.get(id)!, words]] : []))), [data, owners]);
}

/** The bookmarks whose page was never read for its text. */
export function useUnsavedArticles(bookmarks: Bookmark[]): Bookmark[] {
  const userId = useCurrentUserId();
  const { data, isLoading } = useCachedQuery<{ id: string }>("SELECT id FROM blocks WHERE page_id = ? AND type = ?", [
    userId ? systemPageId(userId, "article", ARTICLES_KEY) : "",
    ARTICLE_BLOCK_TYPE,
  ]);
  return useMemo(() => {
    if (isLoading || !userId) return [];
    const held = new Set(data.map((row) => row.id));
    return bookmarks.filter((bookmark) => !held.has(articleId(bookmark.id)));
  }, [bookmarks, data, isLoading, userId]);
}

export const useSavingArticles = () => useSyncExternalStore(savingArticles.subscribe, savingArticles.current, () => null);
