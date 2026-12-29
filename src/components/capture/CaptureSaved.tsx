import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { getApp } from "@/lib/shared/apps";
import { burst } from "@/lib/shared/flourish";
import { captureResultHref, type CaptureResult } from "@/lib/shared/capture-actions";

/** Where a capture went, and what to do next. */
export function CaptureSaved({
  result,
  onOpen,
  onAnother,
  onDone,
  replace,
}: {
  result: CaptureResult;
  /** Closes whatever holds this, as the link leaves for the saved item. */
  onOpen?: () => void;
  onAnother: () => void;
  onDone: () => void;
  /** On a page of its own, which is used up: Back must not return to it. */
  replace?: boolean;
}) {
  const app = getApp(result.appId);
  const mark = useRef<HTMLSpanElement>(null);
  // This only ever appears in answer to a save.
  useEffect(() => {
    const timer = setTimeout(() => burst(mark.current, { size: 1.5 }), 200);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div data-app={app.id} role="status" className="flex flex-col items-center gap-4 py-6 text-center">
      <span ref={mark} className="grid size-[52px] place-items-center rounded-[15px] bg-app/20 text-app">
        <Check className="icon-pop size-7" aria-hidden />
      </span>
      <div className="space-y-1">
        <p className="font-heading text-xl font-bold text-foreground">Saved to {app.name}</p>
        <p className="text-sm text-muted-foreground">It&apos;s on this device now, and uploads when you&apos;re online.</p>
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
        <Button nativeButton={false} render={<Link href={captureResultHref(result)} replace={replace} onClick={onOpen} />}>
          Open {app.name}
          <ArrowRight aria-hidden />
        </Button>
        <Button variant="outline" onClick={onAnother}>
          Capture another
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}
