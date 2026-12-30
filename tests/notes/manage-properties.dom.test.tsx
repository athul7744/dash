/// <reference types="vitest/globals" />

/** The sheet where note properties are made and changed. */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { openTestDatabase, type TestDatabase } from "../tags/sqlite.helpers";

const h = vi.hoisted(() => ({
  db: null as unknown as { all: (sql: string, params?: unknown[]) => unknown[] },
  definitions: [] as unknown[],
  create: vi.fn(async (_name: string, _type: string) => "new"),
  rename: vi.fn(async () => {}),
  configure: vi.fn(async (_id: string, _config: unknown) => {}),
  remove: vi.fn(async () => {}),
}));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@powersync/react", () => ({ useQuery: (sql: string, params?: unknown[]) => ({ data: h.db.all(sql, params), isLoading: false }) }));
vi.mock("@/hooks/use-property-definitions", () => ({ usePropertyDefinitions: () => ({ definitions: h.definitions, isLoading: false }) }));
vi.mock("@/lib/notes/properties", async (original) => ({
  ...(await original<object>()),
  createPropertyDefinition: h.create,
  updatePropertyDefinitionName: h.rename,
  updatePropertyDefinitionConfig: h.configure,
  deletePropertyDefinition: h.remove,
}));

import { ManagePropertiesDialog } from "@/components/notes/ManagePropertiesDialog";

const definition = (id: string, name: string, type: string, config = "{}") => ({ id, user_id: "u1", name, type, config, created_at: "" });
const show = () => render(<ManagePropertiesDialog open onOpenChange={() => {}} />);
const row = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });

let db: TestDatabase;
beforeEach(() => {
  vi.clearAllMocks();
  db = openTestDatabase();
  h.db = db as never;
  h.definitions = [definition("p1", "Author", "text"), definition("p2", "Status", "select", '{"options":["Reading"]}')];
  const page = (id: string, properties: unknown, deleted: string | null = null) => db.insert("pages", { id, user_id: "u1", title: id, properties: JSON.stringify(properties), deleted_at: deleted });
  page("a", { custom: { p1: "Le Guin", p2: "Reading" } });
  page("b", { custom: JSON.stringify({ p1: "Butler" }) });
  page("c", {});
  page("gone", { custom: { p1: "x", p2: "y" } }, "2026-01-01");
});

it("says what each one is and how many notes have it", () => {
  show();
  expect(row("Author").textContent).toContain("Text · on 2 notes");
  expect(row("Status").textContent).toContain("Select · 1 option · on 1 note");
});

it("offers to put them on a note only when it came from one", () => {
  show();
  expect(screen.queryByRole("button", { name: "Add Author to this note" })).toBeNull();
});

it("adds one of the kind picked, and opens a list for its options", async () => {
  show();
  fireEvent.change(screen.getByLabelText("New property"), { target: { value: " Mood " } });
  fireEvent.click(screen.getByRole("radio", { name: "Select" }));
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  await waitFor(() => expect(h.create).toHaveBeenCalledWith("Mood", "select"));
  expect(await screen.findByLabelText("New option")).toBeTruthy();
  expect(row("Mood").getAttribute("aria-expanded")).toBe("true");
});

it("won't add a name that is taken", () => {
  show();
  fireEvent.change(screen.getByLabelText("New property"), { target: { value: "author" } });
  expect(screen.getByText("You already have “author”.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add" }).hasAttribute("disabled")).toBe(true);
});

it("renames, and adds and removes options", async () => {
  show();
  fireEvent.click(row("Status"));
  const name = screen.getByLabelText("Rename Status");
  fireEvent.change(name, { target: { value: "Progress" } });
  fireEvent.blur(name);
  expect(h.rename).toHaveBeenCalledWith("p2", "Progress");
  fireEvent.change(screen.getByLabelText("New option"), { target: { value: "Done" } });
  fireEvent.keyDown(screen.getByLabelText("New option"), { key: "Enter" });
  expect(h.configure).toHaveBeenLastCalledWith("p2", { options: ["Reading", "Done"] });
  fireEvent.click(screen.getByRole("button", { name: "Remove Reading" }));
  expect(h.configure).toHaveBeenLastCalledWith("p2", { options: ["Done"] });
});

it("says how many notes lose something before it deletes", () => {
  show();
  fireEvent.click(row("Author"));
  fireEvent.click(screen.getByRole("button", { name: "Delete property" }));
  const question = screen.getByRole("alertdialog");
  expect(question.textContent).toContain("2 notes lose what you filled in for it.");
  fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
  expect(h.remove).toHaveBeenCalledWith("p1");
});
