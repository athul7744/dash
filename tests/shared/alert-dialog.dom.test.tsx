import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AlertDialog, AlertDialogAction, AlertDialogContent, AlertDialogTitle } from "@/components/ui/alert-dialog";

// jsdom runs no animations, so a closing dialog would be gone at once. This one never finishes.
beforeEach(() => {
  Element.prototype.getAnimations = () => [{ finished: new Promise(() => {}), pending: false, playState: "running" } as unknown as Animation];
});
afterEach(() => {
  delete (Element.prototype as Partial<Element>).getAnimations;
});

it("takes one answer: a press while it fades out does nothing", async () => {
  const onConfirm = vi.fn();
  function Confirm() {
    const [open, setOpen] = useState(true);
    return (
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogTitle>Sure?</AlertDialogTitle>
          <AlertDialogAction
            onClick={() => {
              onConfirm();
              setOpen(false);
            }}
          >
            Yes
          </AlertDialogAction>
        </AlertDialogContent>
      </AlertDialog>
    );
  }
  render(<Confirm />);
  const button = screen.getByRole("button", { name: "Yes" });
  fireEvent.click(button);
  await waitFor(() => expect(screen.getByRole("alertdialog", { hidden: true }).hasAttribute("data-closed")).toBe(true));
  expect(button.isConnected).toBe(true);
  fireEvent.click(button);
  expect(onConfirm).toHaveBeenCalledTimes(1);
});
