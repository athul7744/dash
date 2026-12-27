"use client";

import { CaptureTriage } from "@/components/capture/CaptureTriage";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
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
      <DialogContent className="sm:max-w-[480px]">
        <DialogTitle>{words.title}</DialogTitle>
        <CaptureTriage
          payload={EMPTY}
          mode="modal"
          initialTarget={target}
          fixed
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
