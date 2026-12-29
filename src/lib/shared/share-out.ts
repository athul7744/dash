import { stripRefs } from "@/lib/links/tokens";

export const canShare = () => typeof navigator !== "undefined" && typeof navigator.share === "function";

/** Offers text to another app. Closing the list is not a failure. */
export async function shareText(item: { title?: string; text: string }): Promise<void> {
  try {
    await navigator.share(item);
  } catch (error) {
    if ((error as Error).name !== "AbortError") throw error;
  }
}

/** A quote as it reads elsewhere: the words, who said them, where they are from. */
export function quoteAsText({ text, author, link }: { text: string; author: string; link: string }): string {
  return [`“${stripRefs(text).trim()}”`, author.trim() && `— ${author.trim()}`, link.trim()].filter(Boolean).join("\n");
}

export function bookmarkAsText({ title, url }: { title: string; url: string }): string {
  return [title.trim() === url.trim() ? "" : title.trim(), url.trim()].filter(Boolean).join("\n");
}
