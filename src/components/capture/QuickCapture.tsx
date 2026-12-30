"use client";

import { useEffect, useMemo, useState } from "react";
import { SlidersHorizontal } from "lucide-react";

import { CaptureSaved } from "@/components/capture/CaptureSaved";
import { CaptureTriage } from "@/components/capture/CaptureTriage";
import { CAPTURE_APP, CaptureTypes } from "@/components/capture/CaptureTypes";
import { FormHead } from "@/components/shell/FormHead";
import { useToast } from "@/components/toast/ToastProvider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { FORM_SUBMIT, FORM_TITLE } from "@/components/ui/form-rows";
import { getApp } from "@/lib/shared/apps";
import { readDraft, writeDraft } from "@/lib/shared/draft";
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
    else writeDraft("capture", "");
  }

  // Closing it clears the draft, so one that is still there was cut short. Without one,
  // what was copied, if the browser lets us read it. Neither goes over what is typed
  // meanwhile.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      const text = (await readDraft("capture")) || (await navigator.clipboard?.readText().catch(() => ""))?.trim();
      if (!cancelled && text) setSeed((typed) => typed || text);
    })();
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
      writeDraft("capture", "");
    } catch {
      toast({ message: "Couldn't save that", kind: "failed" });
    } finally {
      setSaving(false);
    }
  };

  const close = () => onOpenChange(false);
  const app = getApp(CAPTURE_APP[target]);
  const heading = <DialogTitle className={FORM_TITLE}>Capture</DialogTitle>;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-app={saved || detailed ? undefined : app.id} className="gap-0 sm:max-w-md">
        <DialogDescription className="sr-only">Save a link or text to Dash.</DialogDescription>

        {saved ? (
          <>
            {heading}
            <CaptureSaved result={saved} onOpen={close} onAnother={() => reset()} onDone={close} />
          </>
        ) : detailed ? (
          <CaptureTriage
            payload={payload}
            mode="modal"
            initialTarget={target}
            heading={heading}
            // Saved from the details, the draft has done its work too.
            onSaved={(result) => {
              writeDraft("capture", "");
              setSaved(result);
            }}
            onClose={close}
          />
        ) : (
          <>
            {/* It takes the color of the app the text will go to, as you type. */}
            <FormHead mark={target === "quote" ? "“" : app.icon} title={heading}>
              <textarea
                autoFocus
                aria-label="Text or link"
                value={seed}
                onChange={(e) => {
                  setSeed(e.target.value);
                  writeDraft("capture", e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    void save();
                  }
                }}
                rows={3}
                placeholder="Paste a link or type anything"
                className="field-sizing-content max-h-[40dvh] min-h-[84px] w-full resize-none bg-transparent font-serif text-[21px] leading-7 text-foreground outline-none placeholder:text-foreground/55"
              />
            </FormHead>
            <div className="py-4">
              <CaptureTypes value={target} onChange={setPicked} />
            </div>
            <Button onClick={save} disabled={!canSave || saving} className={FORM_SUBMIT}>
              {saving ? "Saving…" : "Save"}
            </Button>
            <Button variant="ghost" onClick={() => setDetailed(true)} disabled={!seed.trim()} className="mt-2 text-muted-foreground max-sm:h-11">
              <SlidersHorizontal aria-hidden />
              Add details
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
