import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

function open(onOpenChange = vi.fn(), sheet = true) {
  render(
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent sheet={sheet}><DialogTitle>New task</DialogTitle></DialogContent>
    </Dialog>,
  );
  return onOpenChange;
}
const handle = () => document.querySelector<HTMLElement>('[data-slot="sheet-handle"]');
const drag = (el: HTMLElement, by: number) => {
  fireEvent.pointerDown(el, { clientY: 100 });
  fireEvent.pointerMove(el, { clientY: 100 + by });
  fireEvent.pointerUp(el, { clientY: 100 + by });
};

describe("a dialog as a sheet", () => {
  it("closes on a tap or a long drag of the handle, not a short one", async () => {
    const onOpenChange = open();
    drag(handle()!, 30);
    expect(onOpenChange).not.toHaveBeenCalled();
    drag(handle()!, 120);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledTimes(1));
    expect(onOpenChange.mock.calls[0][0]).toBe(false);
    // What a mouse sends after the same drag must not close it a second time.
    fireEvent.click(handle()!);
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    drag(handle()!, 0);
    fireEvent.click(handle()!);
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });

  it("has no handle when a popup anchors itself", () => {
    open(vi.fn(), false);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(handle()).toBeNull();
  });
});
