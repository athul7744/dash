/// <reference types="vitest/globals" />

/** The property list on a note: what each kind shows, typing in place, and taking one off. */

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  create: vi.fn(async () => "new"),
  toast: vi.fn<(toast: { message: string; actionLabel?: string; onAction?: () => void }) => void>(),
  definitions: [
    ["status", "Status", "select"],
    ["when", "When", "date"],
    ["packed", "Packed", "checkbox"],
    ["people", "People", "number"],
    ["site", "Website", "url"],
    ["where", "Where", "text"],
    ["spare", "Spare", "text"],
  ].map(([id, name, type]) => ({ id, name, type, config: "{}" })),
}));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@powersync/react", () => ({ useQuery: () => ({ data: [], isLoading: false }) }));
vi.mock("@/lib/notes/properties", async (original) => ({ ...(await original<object>()), createPropertyDefinition: mocks.create }));
vi.mock("@/hooks/use-property-definitions", () => ({ usePropertyDefinitions: () => ({ definitions: mocks.definitions }) }));
vi.mock("@/lib/notes/notes", () => ({ updateNotePageProperties: vi.fn(), updateNotePageCustomValue: mocks.update }));
vi.mock("@/components/toast/ToastProvider", () => ({ useToast: () => ({ toast: mocks.toast }) }));

import { NotePageProperties } from "@/components/notes/page/NotePageProperties";

const custom = { status: "Planned", when: "2027-01-09", packed: true, people: 4, site: "https://www.example.com/trip/", where: "By the old crane" };
const open = (props: Partial<Parameters<typeof NotePageProperties>[0]> = {}) => {
  render(<NotePageProperties pageId="note" pageProperties={{ custom }} {...props} />);
  fireEvent.click(screen.getByRole("button", { name: /^Properties/ }));
};

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("NotePageProperties", () => {
  it("counts them while closed, with nothing in it to reach", () => {
    render(<NotePageProperties pageId="note" pageProperties={{ custom }} />);
    expect(screen.getByRole("button", { name: /^Properties/ }).textContent).toBe("Properties6");
    expect(screen.queryByText("By the old crane")).toBeNull();
  });

  it("shows each kind the way it is read", () => {
    open();
    for (const text of ["Planned", "9 Jan 2027", "4", "example.com/trip", "By the old crane"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Packed" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("link", { name: "Open Website" }).getAttribute("href")).toBe("https://www.example.com/trip/");
  });

  it("shows a date that can't be read as it was saved, and the rest of the list with it", () => {
    open({ pageProperties: { custom: { ...custom, when: "next spring" } } });
    expect(screen.getByText("next spring")).toBeTruthy();
    expect(screen.getByText("By the old crane")).toBeTruthy();
  });

  it("types in place, saving as it goes, and is done on Enter", () => {
    open();
    fireEvent.click(screen.getByText("By the old crane"));
    const field = screen.getByRole("textbox", { name: "Where" });
    fireEvent.change(field, { target: { value: "By the\nlighthouse" } });
    expect(mocks.update).toHaveBeenLastCalledWith("note", "where", "By the lighthouse");
    act(() => field.focus());
    fireEvent.keyDown(field, { key: "Enter" });
    expect(screen.queryByRole("textbox", { name: "Where" })).toBeNull();
    expect(screen.getByText("By the lighthouse")).toBeTruthy();
  });

  it("clears a number that is emptied rather than calling it zero", () => {
    open();
    fireEvent.click(screen.getByText("4"));
    fireEvent.change(screen.getByRole("spinbutton", { name: "People" }), { target: { value: "" } });
    expect(mocks.update).toHaveBeenLastCalledWith("note", "people", null);
  });

  it("takes one off with a way back", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Remove Where" }));
    expect(mocks.update).toHaveBeenLastCalledWith("note", "where", undefined);
    act(() => mocks.toast.mock.calls[0][0].onAction!());
    expect(mocks.update).toHaveBeenLastCalledWith("note", "where", "By the old crane");
    expect(screen.getByText("By the old crane")).toBeTruthy();
  });

  it("adds from the Properties dialog, which says what the note already has", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Add a property" }));
    expect(screen.queryByRole("button", { name: "Add Where to this note" })).toBeNull();
    // The one it lacks comes first, and stays there once added.
    const names = () => screen.getAllByRole("listitem").map((item) => item.querySelector(".font-semibold")?.textContent);
    expect(names()).toEqual(["Spare", "Status", "When", "Packed", "People", "Website", "Where"]);
    fireEvent.click(screen.getByRole("button", { name: "Add Spare to this note" }));
    expect(names()[0]).toBe("Spare");
    // The count comes from saved notes, and this one is not saved yet.
    expect(screen.getAllByRole("listitem")[0].textContent).toContain("on 1 note");
    expect(mocks.update).toHaveBeenLastCalledWith("note", "spare", null);
    expect(screen.queryByRole("button", { name: "Add Spare to this note" })).toBeNull();
  });

  it("puts one made there on the note at once", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Add a property" }));
    fireEvent.change(screen.getByLabelText("New property"), { target: { value: "Paid" } });
    fireEvent.click(screen.getByRole("radio", { name: "Checkbox" }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(mocks.update).toHaveBeenLastCalledWith("note", "new", false));
    expect(screen.getByRole("checkbox", { name: "Paid", hidden: true })).toBeTruthy();
  });

  it("offers no way to change a read-only note's", () => {
    open({ isReadOnly: true });
    expect(screen.getByText("By the old crane").closest("[inert]")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remove Where" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add a property" })).toBeNull();
  });
});
