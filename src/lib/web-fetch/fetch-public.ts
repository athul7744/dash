import { fetchableUrl } from "@/lib/bookmarks/ssrf";

const MAX_REDIRECTS = 5;

/**
 * `fetch`, for this server to read an address someone gave it. It checks each redirect as it
 * does the first address, or a page could send this server somewhere private. Null when an
 * address is refused, or there are too many redirects.
 */
export async function fetchPublic(address: string, init: RequestInit): Promise<Response | null> {
  let next = address;
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
    const target = fetchableUrl(next);
    if (!target) return null;
    const res = await fetch(target, { ...init, redirect: "manual" });
    const location = res.headers.get("location");
    if (res.status < 300 || res.status >= 400 || !location) return res;
    void res.body?.cancel();
    next = new URL(location, target).toString();
  }
  return null;
}
