const DOT = "size-1.5 rounded-full bg-app/70 animate-gentle-pulse";

/** The wordmark over three pulsing dots, for a route with no shape of its own to show yet. */
export function BrandLoader() {
  return (
    <div data-app="home" className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-background">
      <span className="animate-fade-slide-in font-heading text-5xl font-bold tracking-tight text-foreground">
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
