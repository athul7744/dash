"use client";

import { CaptureTriage } from "@/components/capture/CaptureTriage";
import { CAPTURE_APP } from "@/components/capture/CaptureTypes";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { FORM_TITLE } from "@/components/ui/form-rows";
import { useToast } from "@/components/toast/ToastProvider";

const EMPTY = { title: "", text: "", url: "" };

const WORDS = {
  quote: { title: "New quote", saved: "Quote added" },
  bookmark: { title: "New bookmark", saved: "Bookmark added" },
};

/** What "New quote" and "New bookmark" open. Nothing is written until it is saved. */
export function NewItemDialog({ target, open, onOpenChange }: { target: keyof typeof WORDS; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { toast } = useToast();
  const words = WORDS[target];
  const close = () => onOpenChange(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-app={CAPTURE_APP[target]} className="gap-0 sm:max-w-md">
        <CaptureTriage
          payload={EMPTY}
          mode="modal"
          initialTarget={target}
          fixed
          heading={<DialogTitle className={FORM_TITLE}>{words.title}</DialogTitle>}
          onClose={close}
          onSaved={() => {
            close();
            toast({ message: words.saved });
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
