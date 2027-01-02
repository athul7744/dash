import { cn } from "@/lib/shared/utils";

const DOT = "size-1.5 rounded-full bg-app/70 animate-gentle-pulse";

/**
 * The wordmark over three pulsing dots, for a route with no shape of its own to show yet.
 * `isStill` where it takes over from another one, so the wordmark doesn't arrive twice.
 */
export function BrandLoader({ isStill = false }: { isStill?: boolean }) {
  return (
    <div data-app="home" className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-background">
      <span className={cn("font-heading text-5xl font-bold tracking-tight text-foreground", !isStill && "animate-fade-slide-in")}>
        Dash<span className="text-app">.</span>
      </span>
      <div className="flex items-center gap-1.5" role="status" aria-label="Loading">
        <span className={DOT} />
        <span className={DOT} style={{ animationDelay: "200ms" }} />
        <span className={DOT} style={{ animationDelay: "400ms" }} />
      </div>
    </div>
  );
}
