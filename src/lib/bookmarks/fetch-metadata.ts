import { saveArticle } from "@/lib/bookmarks/article";
import { updateBookmark } from "@/lib/bookmarks/bookmarks";
import { attachFile, deleteEntityAttachments } from "@/lib/storage/attachments";
import { fetchPreviewImage } from "@/lib/storage/remote-image";
import { fetchPageMetadata } from "@/lib/web-fetch/client";

/** Store a bookmark's preview image (og:image) as its attachment, replacing any
 * prior one. Fetched through the server image proxy to dodge CORS, and bounded
 * on the way in — an og:image is routinely far larger than any card draws it.
 * Best-effort. */
async function persistBookmarkImage(id: string, imageUrl: string): Promise<void> {
  try {
    const preview = await fetchPreviewImage(imageUrl);
    if (!preview) return;
    await deleteEntityAttachments(id); // one preview per bookmark
    await attachFile(preview.blob, { blockId: id }, {
      fileName: preview.fileName,
      mimeType: preview.mimeType,
    });
  } catch {
    /* best-effort — no preview is fine */
  }
}

/**
 * Refetch a bookmark's page metadata from the proxy: persist the preview image
 * when found, and (when `setTitle`) fill in the title. The page's text is kept too. Used both when a bookmark
 * is first added and when the user hits "refresh". Best-effort throughout.
 */
export async function refreshBookmarkMetadata(
  id: string,
  url: string,
  opts: { setTitle?: boolean } = {},
): Promise<void> {
  // Not waited for: the card is ready once it has its title and picture.
  void saveArticle(id, url).catch(() => {});
  const meta = await fetchPageMetadata(url);
  if (!meta) return;
  if (opts.setTitle) {
    const title = meta.title?.trim();
    if (title) await updateBookmark(id, { title });
  }
  const imageUrl = meta.image?.trim();
  if (imageUrl) await persistBookmarkImage(id, imageUrl);
}

/** Refresh title + preview image (existing call sites). */
export async function refreshBookmarkTitle(id: string, url: string): Promise<void> {
  await refreshBookmarkMetadata(id, url, { setTitle: true });
}
