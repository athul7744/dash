import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { EventItem, Occurrence } from "@/lib/events/events";

const h = vi.hoisted(() => ({
  events: [] as unknown[],
  occurrences: [] as unknown[],
  aggregates: new Map<string, unknown>(),
  openTasks: new Map<string, Date>(),
  amounts: { entries: 0, year: 0, total: 0 },
  skip: vi.fn(),
  undoSkip: vi.fn(async () => {}),
  path: "/events/e1",
  push: vi.fn(),
  replace: vi.fn(),
  trash: vi.fn(),
  generate: vi.fn(async (): Promise<string | null> => "t1"),
  updateEvent: vi.fn(async () => {}),
  toggleActive: vi.fn(async () => {}),
  logOccurrence: vi.fn(async () => "o9"),
  deleteOccurrence: vi.fn(async () => {}),
  updateOccurrence: vi.fn(async () => {}),
  createEvent: vi.fn(async () => "e9"),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ prefetch: vi.fn(), push: h.push, replace: h.replace }),
  usePathname: () => h.path,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/command/CommandPaletteProvider", () => ({ useCommandPalette: () => vi.fn() }));
vi.mock("@/components/SyncIndicator", () => ({ SyncIndicator: () => null }));
vi.mock("@/components/SearchIndexProgressBar", () => ({ SearchIndexProgressBar: () => null }));
vi.mock("@/components/SettingsDialog", () => ({ SettingsDialog: () => null }));
vi.mock("@/components/LogViewerDialog", () => ({ LogViewerDialog: () => null }));
vi.mock("@/components/notes/page/ImportLogseqDialog", () => ({ ImportLogseqDialog: () => null }));
vi.mock("@/components/links/LinkedFrom", () => ({ LinkedFrom: ({ targetId }: { targetId: string }) => <div>Linked from {targetId}</div> }));
vi.mock("@/components/links/RefField", () => ({ RefField: ({ ariaLabel, value }: { ariaLabel: string; value: string }) => <input aria-label={ariaLabel} defaultValue={value} /> }));
vi.mock("@/components/links/EntityRefNode", () => ({ dispatchOpenEntity: vi.fn() }));
vi.mock("@/components/tags/TagSelector", () => ({ TagSelector: () => <button type="button">Tags</button> }));
vi.mock("@/components/tags/TagFilterButton", () => ({ TagFilterButton: () => <button type="button">Filter by tag</button> }));
vi.mock("@/components/tags/SelectedTagPills", () => ({ SelectedTagPills: () => null }));
vi.mock("@/hooks/use-entity-tags", () => ({ useEntityTags: () => new Map(), useOptimisticTagIds: (ids: string[]) => [ids, vi.fn()] }));
vi.mock("@/hooks/use-trash-action", () => ({ useTrashAction: () => h.trash }));
vi.mock("@/hooks/use-new-item-param", () => ({ useNewItemParam: () => {} }));
vi.mock("@/hooks/use-search-index", () => ({ useSearchIndexReady: () => false }));
vi.mock("@/lib/search/occurrences", () => ({ searchOccurrences: vi.fn(async () => []) }));
vi.mock("@/lib/links/links", () => ({ reconcileEntityRefs: vi.fn() }));
vi.mock("@/lib/events/materialize", () => ({ generateTaskForEvent: h.generate, skipOccurrence: h.skip }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/lib/events/events", async (original) => ({
  ...(await original<typeof import("@/lib/events/events")>()),
  updateEvent: h.updateEvent,
  toggleActive: h.toggleActive,
  logOccurrence: h.logOccurrence,
  deleteOccurrence: h.deleteOccurrence,
  updateOccurrence: h.updateOccurrence,
  createEvent: h.createEvent,
}));
vi.mock("@/hooks/use-events", () => ({
  useEvents: () => ({ events: h.events, isLoading: false }),
  useEvent: (id: string) => ({ event: (h.events as EventItem[]).find((e) => e.id === id) ?? null, isLoading: false }),
  useOccurrences: () => ({ occurrences: h.occurrences, isLoading: false }),
  useThingAggregates: () => h.aggregates,
  useThingMonths: () => new Map(),
  useOpenEventTasks: () => h.openTasks,
  useAmounts: () => h.amounts,
  useSubjectLabels: () => new Map([["b1", "A page about knots"]]),
  useAllOccurrenceSubjects: () => [],
  usePlaceSuggestions: () => [],
  useActionVocabulary: () => [],
  useEventMaterializer: () => {},
}));

import EventsPage from "@/app/events/page";
import { EventCard } from "@/components/events/EventCard";
import { EventDetailSurface } from "@/components/events/EventDetailSurface";
import { EventEditDialog } from "@/components/events/EventLogNow";
import { EventHeatmap } from "@/components/events/EventHeatmap";
import { EventScheduleDialog } from "@/components/events/EventScheduleDialog";
import { OccurrenceLog } from "@/components/events/OccurrenceLog";
import { ToastProvider } from "@/components/toast/ToastProvider";

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

const anEvent = (patch: Partial<EventItem> = {}): EventItem => ({
  id: "e1", title: "Plank", link: "", taskTitle: "", taskLink: "", priority: "medium", schedule: null, daysBefore: 3, remind: null,
  defaultPlace: "", subjectKind: null, subjectId: null, active: true, lastMaterializedKey: null, lastTaskId: null,
  lastLoggedKey: null, skippedThrough: null, unit: "", createdAt: "", sortRank: "a", ...patch,
});
const anEntry = (patch: Partial<Occurrence> = {}): Occurrence => ({
  id: "o1", thingId: "e1", subjectId: "e1", at: ago(0), action: "Did", place: "", note: "Two minutes", amount: null, source: "manual", subjectKind: "event", ...patch,
});
const show = (ui: React.ReactElement) => render(<ToastProvider>{ui}</ToastProvider>);

beforeEach(() => {
  vi.clearAllMocks();
  h.generate.mockResolvedValue("t1");
  h.events = [];
  h.occurrences = [];
  h.aggregates = new Map();
  h.openTasks = new Map();
  h.amounts = { entries: 0, year: 0, total: 0 };
  h.skip.mockResolvedValue(h.undoSkip);
  h.path = "/events/e1";
});

describe("the events page", () => {
  it("shows what was logged on other apps' items when there are no events", () => {
    h.aggregates = new Map([["b1", { count: 2, days: 2, firstAt: ago(9), lastAt: ago(2), kind: "bookmark" }]]);
    show(<EventsPage />);
    expect(screen.getByRole("link", { name: "Open A page about knots" }).getAttribute("href")).toBe("/events/b1");
    expect(screen.queryByText("No events yet.")).toBeNull();
  });

  it("offers a first event when there is nothing at all, and no filters over it", () => {
    show(<EventsPage />);
    expect(screen.getByText("No events yet.")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Show" })).toBeNull();
  });

  it("makes an event only once it has a name, then opens it", () => {
    h.path = "/events";
    show(<EventsPage />);
    fireEvent.click(screen.getAllByRole("button", { name: "New event" })[0]);
    const dialog = within(screen.getByRole("dialog", { name: "New event" }));
    expect((dialog.getByRole("button", { name: "Create event" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(dialog.getByRole("textbox", { name: "Event name" }), { target: { value: "Haircut" } });
    expect(h.createEvent).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "Create event" }));
    const [[{ id, title, schedule }]] = h.createEvent.mock.calls as unknown as [[{ id: string; title: string; schedule: unknown }]];
    expect(title).toBe("Haircut");
    expect(schedule).toBeNull();
    expect(h.push).toHaveBeenCalledWith(`/events/${id}`);
  });

  it("makes an event with how it repeats, its place and its link", () => {
    show(<EventsPage />);
    fireEvent.click(screen.getAllByRole("button", { name: "New event" })[0]);
    const dialog = within(screen.getByRole("dialog", { name: "New event" }));
    fireEvent.change(dialog.getByRole("textbox", { name: "Event name" }), { target: { value: "Haircut" } });
    fireEvent.click(dialog.getByRole("button", { name: /^Repeat/ }));
    fireEvent.click(dialog.getByRole("button", { name: "Weekly" }));
    // Its name, not its number.
    expect(dialog.getByRole("combobox", { name: "Weekday" }).textContent).toMatch(/day/);
    fireEvent.click(dialog.getByRole("button", { name: "Never" }));
    expect(dialog.getByRole("button", { name: /^Repeat/ }).textContent).toContain("Never");
    fireEvent.click(dialog.getByRole("button", { name: "Interval" }));
    fireEvent.change(dialog.getByRole("spinbutton", { name: "Interval in days" }), { target: { value: "30" } });
    fireEvent.change(dialog.getByLabelText("Usual place"), { target: { value: "Main Street" } });
    fireEvent.change(dialog.getByRole("textbox", { name: "Link" }), { target: { value: "salon.example" } });
    fireEvent.click(dialog.getByRole("button", { name: "Create event" }));
    expect(h.createEvent).toHaveBeenCalledWith(expect.objectContaining({ schedule: { freq: "interval", days: 30 }, defaultPlace: "Main Street", link: "https://salon.example" }));
  });

  it("narrows to what is overdue, and back", () => {
    h.events = [anEvent(), anEvent({ id: "e2", title: "Water filter", schedule: { freq: "interval", days: 90 } })];
    h.aggregates = new Map([
      ["e1", { count: 1, days: 1, firstAt: ago(1), lastAt: ago(1), kind: "event" }],
      ["e2", { count: 3, days: 3, firstAt: ago(400), lastAt: ago(130), kind: "event" }],
    ]);
    show(<EventsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Overdue" }));
    expect(screen.getByRole("button", { name: "Overdue" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("heading", { name: "Water filter" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Plank" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getByRole("heading", { name: "Plank" })).toBeTruthy();
  });

  it("puts what is due next first in Upcoming, by when", () => {
    const at = (days: number) => new Date(Date.now() + days * DAY);
    h.events = [
      anEvent({ id: "log", title: "Call Mum" }),
      anEvent({ id: "done", title: "Passport", schedule: { freq: "once", date: "2020-01-01" }, active: false }),
      anEvent({ id: "off", title: "Gym", schedule: { freq: "weekly", weekday: 1 }, active: false }),
      anEvent({ id: "far", title: "Car service", schedule: { freq: "interval", days: 180 } }),
      anEvent({ id: "near", title: "Plants", schedule: { freq: "interval", days: 3 } }),
      anEvent({ id: "late", title: "Rent", schedule: { freq: "monthly", day: 5 }, lastTaskId: "t5" }),
    ];
    h.aggregates = new Map(["far", "near"].map((id) => [id, { count: 1, days: 1, firstAt: ago(1), lastAt: ago(1), kind: "event" }]));
    h.openTasks = new Map([["late", at(-3)]]);
    show(<EventsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Upcoming" }));
    expect(screen.getAllByRole("heading").map((heading) => heading.textContent).filter((text) => !/Events/.test(text ?? ""))).toEqual([
      "Late", "Rent", "Next 7 days", "Plants", "Later", "Car service", "Paused", "Gym",
    ]);
    expect(screen.getByText("3 days late")).toBeTruthy();
  });

  it("deals each group's cards across the columns from the first", () => {
    const every = (days: number) => (id: string) => anEvent({ id, title: id, schedule: { freq: "interval", days } });
    h.events = [...["a", "b"].map(every(3)), ...["c", "d", "e", "f"].map(every(180))];
    h.aggregates = new Map(["a", "b", "c", "d", "e", "f"].map((id) => [id, { count: 1, days: 1, firstAt: ago(1), lastAt: ago(1), kind: "event" }]));
    show(<EventsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Upcoming" }));
    const columns = [...document.querySelectorAll("section")].map((group) => [...group.querySelectorAll<HTMLElement>("[style*='--of-three']")].map((el) => el.style.getPropertyValue("--of-three"))).filter((g) => g.length > 0);
    expect(columns).toEqual([["1", "2"], ["1", "2", "3", "1"]]);
  });

  it("groups the timeline by day and filters it by note", () => {
    h.events = [anEvent()];
    h.occurrences = [anEntry(), anEntry({ id: "o2", action: "Did", note: "Sore", at: ago(1) })];
    show(<EventsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Timeline" }));
    expect(screen.getByRole("link", { name: "Today" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Yesterday" })).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "sore" } });
    expect(screen.queryByRole("link", { name: "Today" })).toBeNull();
    expect(screen.getByText("Sore")).toBeTruthy();
  });
});

describe("an event card", () => {
  it("logs onto the thing the event tracks", async () => {
    show(<EventCard event={anEvent({ subjectKind: "bookmark", subjectId: "b1" })} />);
    fireEvent.click(screen.getByRole("button", { name: "Log Plank" }));
    fireEvent.click(await screen.findByRole("button", { name: "Log" }));
    expect(h.logOccurrence).toHaveBeenCalledWith("b1", expect.objectContaining({ subjectKind: "bookmark", source: "manual" }));
  });

  it("says when a task was made, and why one wasn't", async () => {
    show(<EventCard event={anEvent()} />);
    const make = async () => {
      fireEvent.click(screen.getByRole("button", { name: "More actions" }));
      fireEvent.click(await screen.findByRole("menuitem", { name: "Make a task" }));
    };
    await make();
    expect((await screen.findByText("Task added")).closest("[data-kind]")?.getAttribute("data-kind")).toBe("done");
    h.generate.mockResolvedValue(null);
    await make();
    expect((await screen.findByText(/Name the event first/)).closest("[data-kind]")?.getAttribute("data-kind")).toBe("failed");
  });

  it("skips a round from its menu, and takes that back", async () => {
    const { unmount } = show(<EventCard event={anEvent({ schedule: { freq: "once", date: "2027-01-05" } })} />);
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    await screen.findByRole("menuitem", { name: "Delete" });
    expect(screen.queryByRole("menuitem", { name: "Skip this time" })).toBeNull();
    unmount();
    show(<EventCard event={anEvent({ schedule: { freq: "monthly", day: 5 } })} />);
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Skip this time" }));
    expect(h.skip).toHaveBeenCalledWith("e1");
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(h.undoSkip).toHaveBeenCalledOnce();
  });

  it("asks how much once the event has a unit, and only takes a number", async () => {
    show(<EventCard event={anEvent({ unit: "₹" })} />);
    fireEvent.click(screen.getByRole("button", { name: "Log Plank" }));
    const field = await screen.findByRole("textbox", { name: "Amount in ₹" });
    fireEvent.change(field, { target: { value: "lots" } });
    expect(field.getAttribute("aria-invalid")).toBe("true");
    fireEvent.change(field, { target: { value: "1,200.50" } });
    fireEvent.click(screen.getByRole("button", { name: "Log" }));
    expect(h.logOccurrence).toHaveBeenCalledWith("e1", expect.objectContaining({ amount: 1200.5 }));
  });

  it("pauses from its menu only when it has a schedule", async () => {
    const { unmount } = show(<EventCard event={anEvent()} />);
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    await screen.findByRole("menuitem", { name: "Delete" });
    expect(screen.queryByRole("menuitem", { name: "Pause scheduling" })).toBeNull();
    unmount();
    show(<EventCard event={anEvent({ schedule: { freq: "interval", days: 7 } })} />);
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Pause scheduling" }));
    expect(h.toggleActive).toHaveBeenCalledWith("e1");
  });
});

describe("an event's page", () => {
  beforeEach(() => {
    h.events = [anEvent({ schedule: { freq: "interval", days: 3 } })];
    h.occurrences = [anEntry()];
    h.aggregates = new Map([["e1", { count: 4, days: 4, firstAt: ago(6), lastAt: ago(0), kind: "event" }]]);
  });

  it("goes back to the list, and logs from the phone's button and the header's", () => {
    show(<EventDetailSurface />);
    // One for a phone, one for a desktop.
    for (const back of screen.getAllByRole("button", { name: "Back" })) fireEvent.click(back);
    expect(h.push.mock.calls).toEqual([["/events"], ["/events"]]);
    expect(screen.getAllByRole("button", { name: "Log now" })).toHaveLength(2);
    expect(screen.getByText("Linked from e1")).toBeTruthy();
  });

  it("deletes from the phone's More menu", async () => {
    show(<EventDetailSurface />);
    fireEvent.click(screen.getAllByRole("button", { name: "More" })[0]);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete event" }));
    expect(h.trash).toHaveBeenCalledWith("event", "e1", "Plank");
    expect(h.push).toHaveBeenCalledWith("/events");
  });

  it("opens another app's item with that app's tile and no schedule", () => {
    h.path = "/events/b1";
    h.occurrences = [anEntry({ subjectKind: "bookmark", subjectId: "b1", thingId: "b1" })];
    show(<EventDetailSurface />);
    const title = screen.getByRole("heading", { level: 1, name: "A page about knots" });
    expect(title.parentElement?.querySelector('[data-app="bookmarks"]')).toBeTruthy();
    expect(screen.queryByRole("button", { name: /schedule/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Open bookmark" })).toBeTruthy();
  });
});

describe("the log", () => {
  it("edits from the row's menu", async () => {
    h.occurrences = [anEntry()];
    show(<OccurrenceLog subjectId="e1" />);
    fireEvent.click(screen.getByRole("button", { name: "Entry actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Note"), { target: { value: "Three minutes" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(h.updateOccurrence).toHaveBeenCalledWith("o1", expect.objectContaining({ note: "Three minutes", action: "Did" }));
  });

  it("gives a deleted entry back whole", async () => {
    h.occurrences = [anEntry({ place: "Home", amount: 1200, source: "task" })];
    show(<OccurrenceLog subjectId="e1" unit="₹" />);
    expect(screen.getByText(/^₹1,200$/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(h.deleteOccurrence).toHaveBeenCalledWith("o1");
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    const { at } = h.occurrences[0] as Occurrence;
    expect(h.logOccurrence).toHaveBeenCalledWith("e1", { id: "o1", at, action: "Did", place: "Home", note: "Two minutes", amount: 1200, source: "task", subjectKind: "event" });
  });
});

describe("an entry with no date", () => {
  it("comes back with no date", async () => {
    h.occurrences = [anEntry({ at: "" })];
    show(<OccurrenceLog subjectId="e1" />);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(h.logOccurrence).toHaveBeenCalledWith("e1", expect.objectContaining({ id: "o1", at: null }));
  });
});

describe("the heatmap", () => {
  it("counts the last year only", () => {
    render(<EventHeatmap dates={[ago(0), ago(3), ago(3), ago(300), ago(400)]} />);
    expect(screen.getByRole("img", { name: "Happened 4 times in the last year" })).toBeTruthy();
    expect(screen.getByText("4 times")).toBeTruthy();
  });

  it("starts scrolled to this week", () => {
    const width = vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(687);
    render(<EventHeatmap dates={[ago(0)]} />);
    expect(screen.getByRole("img").parentElement?.parentElement?.scrollLeft).toBe(687);
    width.mockRestore();
  });
});

describe("the schedule sheet", () => {
  const schedule = { freq: "weekly", weekday: 2 } as const;

  it("removes the schedule and puts the same one back on Undo", async () => {
    show(<EventScheduleDialog event={anEvent({ schedule })} open onOpenChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /^Repeat/ }));
    fireEvent.click(screen.getByRole("button", { name: /Remove schedule/ }));
    expect(h.updateEvent).toHaveBeenLastCalledWith("e1", { schedule: null });
    expect(await screen.findByText("Schedule removed")).toBeTruthy();
    fireEvent.click(screen.getByText("Undo"));
    await waitFor(() => expect(h.updateEvent).toHaveBeenLastCalledWith("e1", { schedule }));
  });

  it("pauses with a switch and closes on its one filled button", () => {
    const onOpenChange = vi.fn();
    show(<EventScheduleDialog event={anEvent({ schedule })} open onOpenChange={onOpenChange} />);
    const toggle = screen.getByRole("switch", { name: "Pause scheduling" });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    expect(h.toggleActive).toHaveBeenCalledWith("e1");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("editing an entry with no date", () => {
  const open = () =>
    render(<EventEditDialog occurrence={{ id: "o1", at: "", action: "Ran", place: "", note: "" } as Occurrence} open onOpenChange={() => {}} />);

  it("keeps it without one until one is picked", () => {
    open();
    expect(screen.getByText("No date")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(h.updateOccurrence).toHaveBeenCalledWith("o1", { at: undefined, action: "Ran", place: "", note: "", amount: null });
  });

  it("takes the one that is picked", () => {
    open();
    fireEvent.click(screen.getByText("No date"));
    fireEvent.click(screen.getByRole("button", { name: "Now" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(h.updateOccurrence).toHaveBeenCalledWith("o1", expect.objectContaining({ at: expect.stringMatching(/^\d{4}-/) }));
  });
});
