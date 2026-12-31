import type { PageMetadata } from "@/lib/bookmarks/metadata";
import { fetchableUrl } from "@/lib/bookmarks/ssrf";

/**
 * Reading other sites, which a page may not do itself (CORS). The server does it
 * (`/api/bookmark-metadata`, `/api/bookmark-page`).
 */

/** A page's title, description and image. Null on any failure: offline, a refused host, a timeout. */
export async function fetchPageMetadata(url: string): Promise<Partial<PageMetadata> | null> {
  try {
    const res = await fetch(`/api/bookmark-metadata?url=${encodeURIComponent(url)}`);
    return res.ok ? ((await res.json()) as Partial<PageMetadata>) : null;
  } catch {
    return null;
  }
}

/** Text in the encoding the page says it is in: older ones are often not UTF-8. */
function decodePage(bytes: Uint8Array, contentType: string): string {
  const named = /charset=["']?([\w-]+)/i;
  // A page's own `<meta charset>` comes in its first kilobyte, in plain ASCII.
  const charset = named.exec(contentType)?.[1] ?? named.exec(new TextDecoder("latin1").decode(bytes.subarray(0, 2048)))?.[1];
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

/**
 * A whole page. `html` is empty when there is an answer but no page in it: an error, or a
 * file. Null when nothing answered.
 */
export async function fetchPageHtml(url: string): Promise<{ html: string } | null> {
  if (!fetchableUrl(url)) return { html: "" };
  try {
    const res = await fetch(`/api/bookmark-page?url=${encodeURIComponent(url)}`);
    if (res.status === 415) return { html: "" };
    return res.ok ? { html: decodePage(new Uint8Array(await res.arrayBuffer()), res.headers.get("x-page-type") ?? "") } : null;
  } catch {
    return null;
  }
}
