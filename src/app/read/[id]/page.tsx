import { ReaderSurface } from "@/components/bookmarks/ReaderSurface";

/** One prerendered page, `_`, stands in for every bookmark (see `offline-shells.ts`). Real ids still render on demand. */
export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function ReadPage() {
  return <ReaderSurface />;
}
