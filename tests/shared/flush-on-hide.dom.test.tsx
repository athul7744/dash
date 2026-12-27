/// <reference types="vitest/globals" />

/** What happens to unsaved work when the app goes away, on any screen. */

import { render } from "@testing-library/react";

const h = vi.hoisted(() => ({ fields: false, blocks: false, saveFields: vi.fn(), saveBlocks: vi.fn() }));
vi.mock("@/lib/shared/debounced-update", () => ({ hasPendingWrites: () => h.fields, flushAllUpdates: h.saveFields }));
vi.mock("@/lib/notes/editor/block-persister", () => ({ hasUnsavedBlockEdits: () => h.blocks, flushAllBlockDocumentPersisters: h.saveBlocks }));

import { FlushOnHide } from "@/components/FlushOnHide";

/** Whether the browser was told to ask before leaving. */
function leave(): boolean {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

beforeEach(() => {
  h.fields = false;
  h.blocks = false;
  render(<FlushOnHide />);
  vi.clearAllMocks();
});

it("lets the page close when everything is saved", () => {
  expect(leave()).toBe(false);
  expect(h.saveBlocks).not.toHaveBeenCalled();
});

it("saves and asks first while note text is unsaved", () => {
  h.blocks = true;
  expect(leave()).toBe(true);
  expect(h.saveBlocks).toHaveBeenCalledTimes(1);
});

it("saves and asks first while a field is unsaved", () => {
  h.fields = true;
  expect(leave()).toBe(true);
  expect(h.saveFields).toHaveBeenCalledTimes(1);
});

it("saves without asking when the app is put away", () => {
  h.fields = true;
  window.dispatchEvent(new Event("pagehide"));
  expect(h.saveFields).toHaveBeenCalledTimes(1);
  expect(h.saveBlocks).toHaveBeenCalledTimes(1);
});
