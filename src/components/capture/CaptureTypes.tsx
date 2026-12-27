import { getApp } from "@/lib/shared/apps";
import type { CaptureTarget } from "@/lib/shared/capture";
import { cn } from "@/lib/shared/utils";

/** The app each capture type is kept in. */
export const CAPTURE_APP: Record<CaptureTarget, string> = {
  bookmark: "bookmarks",
  quote: "quotes",
  task: "tasks",
  note: "notes",
};

const TYPES: { target: CaptureTarget; label: string }[] = [
  { target: "task", label: "Task" },
  { target: "note", label: "Note" },
  { target: "quote", label: "Quote" },
  { target: "bookmark", label: "Link" },
];

/** What the capture becomes: four equal pills, the chosen one in its app's accent. */
export function CaptureTypes({ value, onChange }: { value: CaptureTarget; onChange: (target: CaptureTarget) => void }) {
  return (
    <div role="group" aria-label="Type" className="flex gap-2">
      {TYPES.map(({ target, label }) => (
        <button
          key={target}
          type="button"
          data-app={CAPTURE_APP[target]}
          aria-pressed={target === value}
          title={`Save to ${getApp(CAPTURE_APP[target]).name}`}
          onClick={() => onChange(target)}
          className={cn(
            "h-11 min-w-0 flex-1 rounded-full font-heading text-[15px] leading-none font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
            target === value ? "bg-app text-on-app" : "bg-accent text-foreground hover:bg-accent/70",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
