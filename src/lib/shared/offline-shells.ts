/**
 * Which precached page stands in for an address the device has never opened.
 *
 * A data page's URL is one of many — a note, a day, a tag — so caching each would
 * grow with the vault and still miss the one you open next. Each falls back to its
 * section's precached shell instead: those pages carry no server-rendered content
 * and read what they are about off the address, so the shell hydrates, the client
 * router sees the real URL, and the right thing renders from local SQLite.
 *
 * Where a section draws its list and its detail differently before the data is in,
 * the shell is a detail page (`/notes/_`, `/events/_`, `/tags/_`, `/read/_`): the list's HTML would not
 * match, and React would throw it away and draw the page again.
 *
 * Every shell named here must be in `APP_SHELLS` (next.config.ts), or there is
 * nothing in the cache to serve.
 */
const SECTIONS: readonly { prefix: string; shell: string }[] = [
  { prefix: "/notes/", shell: "/notes/_" },
  { prefix: "/day/", shell: "/day" },
  { prefix: "/events/", shell: "/events/_" },
  { prefix: "/tags/", shell: "/tags/_" },
  { prefix: "/read/", shell: "/read/_" },
];

export const OFFLINE_SHELLS = SECTIONS.map(({ shell }) => shell);

/** The shell for a path, or null when it has no stand-in. */
export function offlineShellFor(pathname: string): string | null {
  return SECTIONS.find(({ prefix }) => pathname.startsWith(prefix) && pathname.length > prefix.length)?.shell ?? null;
}
