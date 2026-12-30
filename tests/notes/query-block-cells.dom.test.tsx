/// <reference types="vitest/globals" />

/** A cell of a query's table: what it saves, and when. */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/lib/notes/notes", () => ({ updateNotePageCustomValue: h.save }));

import { InlineCellValue } from "@/components/notes/QueryBlockCells";
import type { PropertyDefinitionRow } from "@/hooks/use-property-definitions";

const definitions = [
  { id: "author", name: "Author", type: "text" },
  { id: "pages", name: "Pages", type: "number" },
  { id: "due", name: "Due", type: "date" },
] as PropertyDefinitionRow[];
const show = (propertyId: string, value: unknown) => render(<InlineCellValue pageId="p1" propertyId={propertyId} value={value} definitions={definitions} allTags={[]} />);

afterEach(() => {
  cleanup();
  h.save.mockClear();
});

it("saves what is typed on leaving the field, a number as a number", () => {
  show("author", null);
  fireEvent.click(screen.getByRole("button"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Le Guin" } });
  fireEvent.blur(screen.getByRole("textbox"));
  expect(h.save).toHaveBeenCalledWith("p1", "author", "Le Guin");

  cleanup();
  show("pages", 12);
  fireEvent.click(screen.getByRole("button"));
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "340" } });
  fireEvent.blur(screen.getByRole("spinbutton"));
  expect(h.save).toHaveBeenLastCalledWith("p1", "pages", 340);
});

it("saves nothing for a cell that is pressed and left as it was", () => {
  show("author", null);
  fireEvent.click(screen.getByRole("button"));
  fireEvent.blur(screen.getByRole("textbox"));
  expect(h.save).not.toHaveBeenCalled();
});

it("saves what is typed when the table goes away under it", () => {
  const { unmount } = show("author", "Butler");
  fireEvent.click(screen.getByRole("button"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Octavia Butler" } });
  unmount();
  expect(h.save).toHaveBeenCalledWith("p1", "author", "Octavia Butler");
});

it("shows a date that can't be read as it was saved", () => {
  show("due", "next week");
  expect(screen.getByRole("button").textContent).toBe("next week");
  cleanup();
  show("due", "2026-03-09");
  expect(screen.getByRole("button").textContent).toBe("Mar 9, 2026");
});
