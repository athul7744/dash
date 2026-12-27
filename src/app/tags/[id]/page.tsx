/**
 * Prerenders one id as a stand-in for all of them, which the service worker
 * serves for a tag never opened before (see `offline-shells.ts`). Real ids still
 * render on demand.
 */
export function generateStaticParams() {
  return [{ id: "_" }];
}

// The layout draws the page, reading the tag off the address.
export default function TagPage() {
  return null;
}
