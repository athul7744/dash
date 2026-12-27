"use client";

import { useEffect, useMemo, useState } from "react";
import { SlidersHorizontal } from "lucide-react";

import { CaptureSaved } from "@/components/capture/CaptureSaved";
import { CaptureTriage } from "@/components/capture/CaptureTriage";
import { CaptureTypes } from "@/components/capture/CaptureTypes";
import { useToast } from "@/components/toast/ToastProvider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { getCurrentUserId } from "@/lib/shared/auth";
import { canSaveCapture, captureFields, classifyShare, fitCaptureFields, type CaptureTarget } from "@/lib/shared/capture";
import { buildCaptureInput, saveCapture, type CaptureResult } from "@/lib/shared/capture-actions";

/**
 * In-app quick capture: paste or type anything, say what it is, save. The type is
 * guessed as you type until you pick one. "Add details" opens the full triage
 * (title, tags, due date, author) with what is already there. Covers desktop and
 * any time the system share sheet isn't used. Best-effort clipboard prefill on
 * open (falls back to manual paste).
 */
export function QuickCapture({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { toast } = useToast();
  const [seed, setSeed] = useState("");
  const [picked, setPicked] = useState<CaptureTarget | null>(null);
  const [detailed, setDetailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<CaptureResult | null>(null);

  const reset = () => {
    setSeed("");
    setPicked(null);
    setDetailed(false);
    setSaved(null);
  };

  // Start over each time the dialog opens (render-time, so no cascading-effect
  // setState).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) reset();
  }

  // Best-effort clipboard prefill on open (async callback — falls back to manual paste).
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void navigator.clipboard
      ?.readText()
      .then((text) => {
        // Never over something already typed while the read was pending.
        if (!cancelled && text?.trim()) setSeed((typed) => typed || text.trim());
      })
      .catch(() => {
        /* clipboard blocked */
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const payload = useMemo(() => ({ title: "", text: seed.trim(), url: "" }), [seed]);
  const guess = useMemo(() => classifyShare(payload), [payload]);
  const target = picked ?? guess.target;
  const fields = fitCaptureFields(target, captureFields(payload, guess.link));
  const canSave = canSaveCapture(target, fields);

  const save = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    try {
      if (!(await getCurrentUserId())) return; // not signed in — bail (proxy normally prevents this)
      setSaved(await saveCapture(buildCaptureInput(target, fields)));
    } catch {
      toast({ message: "Couldn't save that", kind: "failed" });
    } finally {
      setSaving(false);
    }
  };

  const close = () => onOpenChange(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogTitle>Capture</DialogTitle>
        <DialogDescription className="sr-only">Save a link or text to Dash.</DialogDescription>

        {saved ? (
          <CaptureSaved result={saved} onOpen={close} onAnother={reset} onDone={close} />
        ) : detailed ? (
          <CaptureTriage payload={payload} mode="modal" initialTarget={target} onClose={close} />
        ) : (
          <div className="flex flex-col gap-4">
            <Textarea
              autoFocus
              aria-label="Text or link"
              value={seed}
              onChange={(e) => setSeed(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  void save();
                }
              }}
              rows={1}
              placeholder="Paste a link or type anything"
              className="max-h-[40dvh] min-h-[54px] resize-none rounded-[27px] px-5 py-3.5 text-[17px] leading-6 md:text-[17px]"
            />
            <CaptureTypes value={target} onChange={setPicked} />
            <Button onClick={save} disabled={!canSave || saving} className="h-[52px] font-heading text-[17px] font-bold max-sm:h-[52px] max-sm:text-[17px]">
              {saving ? "Saving…" : "Save"}
            </Button>
            <div className="-my-1 flex items-center justify-between">
              <Button variant="ghost" onClick={() => setDetailed(true)} disabled={!seed.trim()} className="text-muted-foreground">
                <SlidersHorizontal aria-hidden />
                Add details
              </Button>
              <Button variant="ghost" onClick={close} className="text-muted-foreground">
                Cancel
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
