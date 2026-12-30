/** The import's steps: choose a vault, see what comes in, import, undo. */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { openTestDatabase, type TestDatabase } from "../../tags/sqlite.helpers";

const h = vi.hoisted(() => ({ db: null as unknown as Record<string, unknown>, push: vi.fn(), pick: vi.fn() }));
vi.mock("@/lib/powersync/db", () => ({
  get db() {
    return h.db;
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push }) }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: () => Promise.resolve("user-1") }));
vi.mock("@/lib/storage/attachments", () => ({ storeFileBytes: vi.fn(), insertAttachmentRow: vi.fn(), discardStoredBytes: vi.fn(), deleteEntityAttachments: vi.fn() }));
vi.mock("@/lib/notes/import/pick-markdown-files", async (original) => ({ ...(await original<object>()), pickVaultFiles: h.pick }));

import { ImportLogseqDialog } from "@/components/notes/page/ImportLogseqDialog";

let db: TestDatabase;
const onOpenChange = vi.fn();

const pickVault = (vault: Record<string, string>) =>
  h.pick.mockResolvedValue(
    Object.entries(vault).map(([path, text]) => {
      const name = path.split("/").pop()!;
      // jsdom's File has no text().
      return { name, type: "", text: () => Promise.resolve(text), webkitRelativePath: `My vault/${path}` };
    }),
  );
const titles = () => db.all<{ title: string }>("SELECT title FROM pages WHERE deleted_at IS NULL ORDER BY title").map((row) => row.title);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.clearAllMocks();
  db = openTestDatabase();
  h.db = db;
  render(<ImportLogseqDialog open onOpenChange={onOpenChange} />);
});

it("brings a vault in with three taps, and takes it out with one", async () => {
  pickVault({ "pages/Boat.md": "tags:: sea\n\n- TODO pack", "pages/Tom.md": "- hi", "journals/2026_12_30.md": "- a day" });
  press("Choose folder");
  await screen.findByText("Ready to import");
  expect(screen.getByRole("button", { name: /^Notes.*2$/ })).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Journal days.*1$/ })).toBeTruthy();
  expect(titles()).toEqual([]);

  press("Import");
  await screen.findByText("Import done");
  expect(titles()).toEqual(["Boat", "Journal · Wed, Dec 30, 2026", "Tom"]);
  expect(db.all("SELECT name FROM tags")).toEqual([{ name: "sea" }]);

  press("Undo import");
  await screen.findByText("Import undone");
  expect(titles()).toEqual([]);
});

it("says so when there are no notes, and nothing when the picker was closed", async () => {
  pickVault({ "readme.txt": "hello" });
  press("Choose folder");
  expect((await screen.findByRole("alert")).textContent).toContain("no Logseq notes in “My vault”");
  h.pick.mockResolvedValue(null);
  press("Choose folder");
  await waitFor(() => expect(h.pick).toHaveBeenCalledTimes(2));
  expect(screen.getByRole("button", { name: "Choose folder" })).toBeTruthy();
});

it("leaves out what was unticked, and goes back from a list without closing", async () => {
  pickVault({ "pages/Boat.md": "- a", "pages/Tom.md": "- b" });
  press("Choose folder");
  await screen.findByText("Ready to import");
  press(/^Notes/);
  fireEvent.click(within(await screen.findByRole("list")).getByRole("checkbox", { name: "Tom" }));
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await screen.findByText("Ready to import");
  expect(onOpenChange).not.toHaveBeenCalled();

  press("Import");
  await screen.findByText("Import done");
  expect(titles()).toEqual(["Boat"]);
});

it("has nothing to import the second time", async () => {
  db.insert("pages", { id: "p", title: "Boat", properties: JSON.stringify({ importedFrom: "pages/Boat.md" }) });
  pickVault({ "pages/Boat.md": "- a" });
  press("Choose folder");
  await screen.findByText("Nothing to import");
  expect(screen.getByText(/imported before/)).toBeTruthy();
  expect((screen.getByRole("button", { name: "Import" }) as HTMLButtonElement).disabled).toBe(true);
});
