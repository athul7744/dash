import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** The picker shows dozens of icons at once, so their pictures come a category at a time. */

const fetched = vi.fn();
const pictureOf = async (name: string) => (await screen.findByTitle(name)).querySelector("img")?.getAttribute("src");

async function open() {
  const { IconPickerPanel } = await import("@/components/notes/IconPickerPanel");
  render(<IconPickerPanel onSelect={() => {}} />);
}

beforeEach(() => {
  vi.resetModules();
  fetched.mockReset();
  vi.stubGlobal("fetch", fetched);
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => vi.unstubAllGlobals());

it("draws the icons from one file, not one each", async () => {
  fetched.mockImplementation(async () => Response.json({ accordion: "<svg>a</svg>" }));
  await open();
  await waitFor(async () => expect(await pictureOf("accordion")).toBe("data:image/svg+xml,%3Csvg%3Ea%3C%2Fsvg%3E"));
  const addresses = fetched.mock.calls.map(([address]) => address);
  expect(addresses[0]).toBe("/icons/emoji/sets/activities.json");
  expect(new Set(addresses).size).toBe(addresses.length);
  expect(addresses.length).toBeLessThan(4);
});

it("falls back to an icon's own file when its set does not load", async () => {
  fetched.mockImplementation(async () => new Response("", { status: 504 }));
  await open();
  await waitFor(async () => expect(await pictureOf("accordion")).toBe("/icons/emoji/accordion.svg"));
});
