import { cn } from "@/lib/shared/utils";

const BLOBS = [
  "drift-a top-[-14%] left-[-22%] size-[360px]",
  "drift-b top-[6%] left-[42%] size-[330px]",
  "drift-c top-[42%] left-[4%] size-[340px]",
];

/**
 * Three soft colours moving slowly behind a surface. Only Dash, Search and the
 * Quotes and Bookmarks heroes have one: never behind a list, a grid, a note or a
 * form. It holds still under reduced motion and when Settings turns it off.
 */
export function Drift({ colors, strength = 0.4, className }: { colors: [string, string, string]; strength?: number; className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      {BLOBS.map((blob, i) => (
        <span
          key={blob}
          className={cn("drift-blob absolute rounded-full", blob)}
          style={{ background: `radial-gradient(circle, ${colors[i]} 0%, transparent 68%)`, ["--drift-strength" as string]: strength }}
        />
      ))}
    </div>
  );
}
