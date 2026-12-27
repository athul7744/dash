/**
 * Prerenders the list, and one id as a stand-in for every note, which the service
 * worker serves for a note never opened before (see `offline-shells.ts`). Real
 * ids still render on demand.
 */
export function generateStaticParams() {
  return [{ slug: [] }, { slug: ["_"] }];
}

// The notes UI lives in the persistent shell rendered by `notes/layout.tsx`
// (see NotesWorkspace), so it survives `[[...slug]]` param changes without a
// full-page skeleton flash. This page segment intentionally renders nothing.
export default function NotesPage() {
  return null;
}
