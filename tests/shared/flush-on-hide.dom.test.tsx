/// <reference types="vitest/globals" />

/** What happens to unsaved work when the app goes away, on any screen. */

import { render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ fields: false, blocks: false, saveFields: vi.fn(), saveBlocks: vi.fn() }));
vi.mock("@/lib/shared/debounced-update", () => ({ hasPendingWrites: () => h.fields, flushForPause: h.saveFields }));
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

describe("with a title still being typed", () => {
  const typeAndLeave = (phone: boolean) => {
    vi.stubGlobal("matchMedia", () => ({ matches: phone }));
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const onBlur = vi.fn();
    render(<input aria-label="Title" onBlur={onBlur} />);
    screen.getByRole("textbox", { name: "Title" }).focus();
    document.dispatchEvent(new Event("visibilitychange"));
    return onBlur;
  };
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("commits it first when a phone puts the app away", () => {
    const onBlur = typeAndLeave(true);
    expect(onBlur).toHaveBeenCalledTimes(1);
    expect(onBlur.mock.invocationCallOrder[0]).toBeLessThan(h.saveFields.mock.invocationCallOrder[0]);
  });

  it("keeps the caret where it is when a desktop switches tabs", () => {
    expect(typeAndLeave(false)).not.toHaveBeenCalled();
    expect(h.saveFields).toHaveBeenCalledTimes(1);
  });
});

it("saves without asking when the app is put away", () => {
  h.fields = true;
  window.dispatchEvent(new Event("pagehide"));
  expect(h.saveFields).toHaveBeenCalledTimes(1);
  expect(h.saveBlocks).toHaveBeenCalledTimes(1);
});
